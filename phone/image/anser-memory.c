/* Keeps the phone usable when memory runs low: closes apps before it stands still.
 *
 * Without it the kernel moves memory to and fro for minutes and nothing answers.
 * The program sleeps until the kernel reports that something had to wait for memory
 * (/proc/pressure/memory). The engine marks its processes in oom_score_adj: 100 in
 * front, 133 when it plays something, 167 and 200 in the background, 233 for one that only
 * waits to be used, 0 for itself. The less memory there is, the more of them may go;
 * the highest mark goes first and of equal ones the largest. Anser opens a closed app
 * again where it was, and systemd starts the engine again.
 *
 * phone/slot/build.sh builds it, static, so that nothing it needs can be moved out
 * of memory. phone/tests/memory.py tests it. */
#define _GNU_SOURCE
#include <ctype.h>
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#define USER 5599 /* Anser's */

/* Below so many MB of usable memory, marks from here on may be closed. */
static const struct { long mb; int mark; } LEVELS[] = {{60, 0}, {110, 100}, {170, 133}, {260, 167}, {375, 233}};
#define N 5

static int get(const char *path, char *to, int size) {
  int f = open(path, O_RDONLY | O_CLOEXEC), n;
  if (f < 0) return -1;
  n = read(f, to, size - 1); close(f);
  if (n < 0) return -1;
  to[n] = 0; return n;
}

static long number(const char *text, const char *name) {
  const char *p = strstr(text, name);
  return p ? strtol(p + strlen(name), NULL, 10) : 0;
}

static long usable(void) {
  char m[4096];
  return get("/proc/meminfo", m, sizeof m) < 0 ? 9999 : number(m, "MemAvailable:") / 1024;
}

/* The process to close: the highest mark, but at least `from`. 0: there is none. */
static int choose(int from, int *mark, long *mb, char *name) {
  DIR *d = opendir("/proc"); struct dirent *e; int best = 0; *mark = from - 1; *mb = -1;
  if (!d) return 0;
  while ((e = readdir(d))) {
    char path[64], t[4096], this[32] = "?"; struct stat s; int m; long size; int pid = atoi(e->d_name);
    if (!isdigit(e->d_name[0])) continue;
    snprintf(path, sizeof path, "/proc/%d", pid);
    if (stat(path, &s) || s.st_uid != USER) continue;
    snprintf(path, sizeof path, "/proc/%d/oom_score_adj", pid);
    if (get(path, t, sizeof t) < 0 || (m = atoi(t)) < from || m < *mark) continue;
    snprintf(path, sizeof path, "/proc/%d/status", pid);
    if (get(path, t, sizeof t) < 0) continue;
    sscanf(t, "Name: %31[^\n]", this);
    /* Home and the keyboard are missed at once, so they go after other apps. */
    if ((m == 167 || m == 200) && (!strcmp(this, "homescreen") || !strcmp(this, "keyboard"))) m = 133;
    if (m < from || m < *mark) continue;
    size = (number(t, "VmRSS:") + number(t, "VmSwap:")) / 1024;
    if (m > *mark || size > *mb) { best = pid; *mark = m; *mb = size; strcpy(name, this); }
  }
  closedir(d); return best;
}

static void rest(int ms) { struct timespec t = {ms / 1000, ms % 1000 * 1000000L}; nanosleep(&t, NULL); }

/* Closes what has to go. Everything stood still for a while: one level more. */
static int act(int still) {
  int closed = 0;
  for (;;) {
    long mb = usable(), size; int i = 0, pid, mark; char name[32] = "?";
    while (i < N && mb >= LEVELS[i].mb) i++;
    if (still && i > 0 && mb < 600) i--;
    if (i >= N || !(pid = choose(LEVELS[i].mark, &mark, &size, name))) return closed;
    if (kill(pid, SIGKILL)) return closed;
    printf("memory: %ld MB left%s, closed %s (mark %d, %ld MB)\n", mb, still ? ", all stood still" : "", name, mark, size);
    fflush(stdout); closed++; still = 0;
    for (int n = 0; n < 40 && !kill(pid, 0); n++) rest(25);
    rest(100); /* what it had is free a moment later */
  }
}

static int listen_for(const char *what) {
  int f = open("/proc/pressure/memory", O_RDWR | O_NONBLOCK | O_CLOEXEC);
  if (f < 0 || write(f, what, strlen(what) + 1) < 0) { perror("pressure"); exit(1); }
  return f;
}

int main(void) {
  struct pollfd p[2] = {{listen_for("some 70000 1000000"), POLLPRI, 0}, {listen_for("full 200000 1000000"), POLLPRI, 0}};
  if (mlockall(MCL_CURRENT | MCL_FUTURE)) perror("mlockall");
  setvbuf(stdout, NULL, _IOLBF, 512);
  for (int wait = -1;;) {
    int n = poll(p, 2, wait);
    if (n < 0 && errno != EINTR) { perror("poll"); return 1; }
    if (n > 0 && ((p[0].revents | p[1].revents) & POLLERR)) return 1;
    /* After an event look again for a while: memory may go on running out. */
    if (n > 0 || wait >= 0) { int left = act(n > 0 && (p[1].revents & POLLPRI)); wait = left || n > 0 ? 250 : -1; }
  }
}

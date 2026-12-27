/* shown <ms>: when the display receives a new picture. Watches the display
 * chip's interrupt counter and prints the time of each change in milliseconds
 * since 1970. Steps closer than 6 ms belong to one picture. */
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
static double now(void) { struct timespec t; clock_gettime(CLOCK_REALTIME, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
static long count(int fd) {
  static char b[65536]; size_t n = 0; ssize_t r;
  lseek(fd, 0, SEEK_SET);
  while (n < sizeof b - 1 && (r = read(fd, b + n, sizeof b - 1 - n)) > 0) n += (size_t)r;
  b[n] = 0; char *m = strstr(b, " MDSS\n"); if (!m) return -1;
  while (m > b && m[-1] != '\n') m--;
  m = strchr(m, ':') + 1; long s = 0; char *e;
  for (int i = 0; i < 8; i++) { s += strtol(m, &e, 10); m = e; }
  return s;
}
int main(int c, char **v) {
  int fd = open("/proc/interrupts", O_RDONLY); double end = now() + (c > 1 ? atof(v[1]) : 1000), last = 0; long k = count(fd);
  if (k < 0) { fprintf(stderr, "no display counter\n"); return 1; }
  while (now() < end) { long n = count(fd); double t = now(); if (n != k) { k = n; if (t - last > 6) printf("%.0f\n", t); last = t; } usleep(1500); }
  return 0;
}

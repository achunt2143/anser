/* finger <device> <x1> <y1> <x2> <y2> <ms> [hz]: one finger on the touch panel,
 * as the panel's own driver reports it (0..1000 of the width and height).
 * Prints the time of the first and last touch in milliseconds since 1970. */
#include <errno.h>
#include <fcntl.h>
#include <linux/input.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/ioctl.h>
#include <time.h>
#include <unistd.h>
static int fd;
static void ev(int type, int code, int value) {
  struct input_event e = {0}; e.type = type; e.code = code; e.value = value;
  if (write(fd, &e, sizeof e) != sizeof e) { perror("write"); exit(1); }
}
static double now(void) { struct timespec t; clock_gettime(CLOCK_REALTIME, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
int main(int c, char **v) {
  if (c < 7) { fprintf(stderr, "usage: finger device x1 y1 x2 y2 ms [hz]\n"); return 2; }
  struct input_absinfo ax, ay;
  if ((fd = open(v[1], O_RDWR)) < 0 || ioctl(fd, EVIOCGABS(ABS_MT_POSITION_X), &ax) || ioctl(fd, EVIOCGABS(ABS_MT_POSITION_Y), &ay)) { perror(v[1]); return 1; }
  double x1 = atof(v[2]), y1 = atof(v[3]), x2 = atof(v[4]), y2 = atof(v[5]), ms = atof(v[6]), hz = c > 7 ? atof(v[7]) : 100;
  int n = (int)(ms * hz / 1000); if (n < 1) n = 1;
  double first = now(), last = first;
  for (int i = 0; i <= n; i++) {
    double p = (double)i / n; last = now();
    ev(EV_ABS, ABS_MT_SLOT, 0);
    if (!i) { ev(EV_ABS, ABS_MT_TRACKING_ID, 777); ev(EV_KEY, BTN_TOUCH, 1); }
    ev(EV_ABS, ABS_MT_POSITION_X, (int)((x1 + (x2 - x1) * p) * ax.maximum / 1000));
    ev(EV_ABS, ABS_MT_POSITION_Y, (int)((y1 + (y2 - y1) * p) * ay.maximum / 1000));
    ev(EV_ABS, ABS_MT_PRESSURE, 60 + i % 2); ev(EV_SYN, SYN_REPORT, 0);
    usleep((useconds_t)(1e6 / hz));
  }
  ev(EV_ABS, ABS_MT_SLOT, 0); ev(EV_ABS, ABS_MT_TRACKING_ID, -1); ev(EV_KEY, BTN_TOUCH, 0); ev(EV_SYN, SYN_REPORT, 0);
  printf("%.0f %.0f %.0f\n", first, last, now());
  return 0;
}

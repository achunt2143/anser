/* The phone's sensors, for anser-devices. Reads "light on", "light off",
 * "near …", "turn …" and "motion …" from its input and writes a line for each
 * change:
 *   turn 90      how far the phone is turned clockwise: 0, 90, 180, 270
 *   light 35     lux
 *   near 1       something is close to the screen (0: not any more)
 *   motion x y z acceleration in m/s2, ten times a second
 * Android's driver is loaded into this program by libhybris, as the base's own
 * sensor service can't talk to it. The structures are those of Android's
 * hardware/sensors.h (Apache-2.0), as far as they are used here. */
#include <dlfcn.h>
#include <errno.h>
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

struct module;
struct methods { int (*open)(const struct module *, const char *, void **); };
struct module { uint32_t tag; uint16_t api, hal; const char *id, *name, *author; struct methods *methods; void *dso; uint64_t reserved[32 - 7]; };
struct sensor { const char *name, *vendor; int version, handle, type; float range, resolution, power; int32_t min_delay; uint32_t fifo_reserved, fifo_max; const char *string_type, *permission; long max_delay; uint64_t flags; void *reserved[2]; };
struct sensors_module { struct module common; int (*list)(struct sensors_module *, struct sensor const **); int (*mode)(unsigned); };
struct event { int32_t version, sensor, type, reserved0; int64_t time; float data[16]; uint32_t flags, reserved1[3]; };
struct device { uint32_t tag, version; struct module *module; uint64_t reserved[12]; int (*close)(struct device *); };
struct poll_device { struct device common; int (*activate)(struct poll_device *, int, int); int (*delay)(struct poll_device *, int, int64_t);
  int (*poll)(struct poll_device *, struct event *, int); int (*batch)(struct poll_device *, int, int, int64_t, int64_t); };

enum { ACCELEROMETER = 1, LIGHT = 5, PROXIMITY = 8 };
static const struct { const char *word; int type, ms; } KINDS[] = {{"turn", ACCELEROMETER, 100}, {"motion", ACCELEROMETER, 100}, {"light", LIGHT, 200}, {"near", PROXIMITY, 100}};
enum { TURN, MOTION, LIGHTS, NEAR, COUNT };
static struct poll_device *dev;
static const struct sensor *sensors[COUNT];
static volatile int on[COUNT];

/* Whoever switches one on wants to hear how things are, changed or not. */
static volatile int fresh[COUNT];

static void set(int k, int want) {
  int before = 0, after = 0;
  for (int i = 0; i < COUNT; i++) if (sensors[i] == sensors[k]) before |= on[i];
  if (want && !on[k]) fresh[k] = 1;
  on[k] = want;
  for (int i = 0; i < COUNT; i++) if (sensors[i] == sensors[k]) after |= on[i];
  if (!sensors[k] || before == after) return;
  if (after) dev->batch(dev, sensors[k]->handle, 0, KINDS[k].ms * 1000000LL, 0);
  int e = dev->activate(dev, sensors[k]->handle, after);
  if (e) fprintf(stderr, "%s: activate says %d\n", KINDS[k].word, e);
}

/* The turn changes when the phone has been held the new way for a moment, and
 * well past the diagonal. Lying flat it stays what it was. */
static void turned(const float *a) {
  static int now = -1, next = -1, times;
  if (fresh[TURN]) { fresh[TURN] = 0; now = next = -1; times = 0; }
  float x = a[0], y = a[1], side = sqrtf(x * x + y * y);
  if (side < 5 || fabsf(a[2]) > 8.5f) { times = 0; return; }
  float angle = atan2f(x, y) * 57.29578f; /* 0 upright, 90 its left side down... */
  int near = ((int)lroundf(angle / 90) & 3) * 90;
  float off = fabsf(remainderf(angle - near, 360));
  if (near == now || off > 30) { times = 0; return; }
  if (near != next) { next = near; times = 0; }
  if (++times >= 4 || now < 0) { now = near; times = 0; printf("turn %d\n", (360 - now) % 360); }
}

static void *listen_in(void *unused) {
  char line[64], word[16], state[16];
  while (fgets(line, sizeof line, stdin))
    if (sscanf(line, "%15s %15s", word, state) == 2)
      for (int k = 0; k < COUNT; k++) if (!strcmp(word, KINDS[k].word)) set(k, !strcmp(state, "on"));
  for (int k = 0; k < COUNT; k++) set(k, 0);
  exit(0);
  return unused;
}

int main(void) {
  int (*get)(const char *, const struct module **);
  void *lib = dlopen("libhardware.so.2", RTLD_LAZY);
  const struct module *m; const struct sensor *list; pthread_t t;
  if (!lib || !(get = (int (*)(const char *, const struct module **))dlsym(lib, "hw_get_module"))) { fprintf(stderr, "%s\n", dlerror()); return 1; }
  if (get("sensors", &m) || m->methods->open(m, "poll", (void **)&dev)) { fprintf(stderr, "no sensors\n"); return 1; }
  int n = ((struct sensors_module *)m)->list((struct sensors_module *)m, &list);
  setvbuf(stdout, NULL, _IOLBF, 0);
  for (int k = 0; k < COUNT; k++)
    for (int i = 0; i < n && !sensors[k]; i++) if (list[i].type == KINDS[k].type) sensors[k] = &list[i];
  for (int i = 0; i < n; i++) dev->activate(dev, list[i].handle, 0);
  for (int k = 0; k < COUNT; k++) printf("has %s %s\n", KINDS[k].word, sensors[k] ? sensors[k]->name : "-");
  pthread_create(&t, NULL, listen_in, NULL);
  struct event e[16]; float lux = -1; int near = -1;
  for (;;) {
    int got = dev->poll(dev, e, 16);
    if (got < 0) { if (got == -EINTR) continue; fprintf(stderr, "poll says %d\n", got); return 1; }
    for (int i = 0; i < got; i++) {
      if (e[i].type == ACCELEROMETER) {
        if (on[TURN]) turned(e[i].data);
        if (on[MOTION]) printf("motion %.2f %.2f %.2f\n", e[i].data[0], e[i].data[1], e[i].data[2]);
      } else if (e[i].type == LIGHT && on[LIGHTS]) {
        if (fresh[LIGHTS]) { fresh[LIGHTS] = 0; lux = -1; }
        if (lux < 0 || fabsf(e[i].data[0] - lux) > lux * 0.1f + 1) printf("light %.0f\n", lux = e[i].data[0]);
      } else if (e[i].type == PROXIMITY && on[NEAR]) {
        int is = e[i].data[0] < 5 && e[i].data[0] < sensors[NEAR]->range;
        if (fresh[NEAR]) { fresh[NEAR] = 0; near = -1; }
        if (is != near) printf("near %d\n", near = is);
      }
    }
  }
}

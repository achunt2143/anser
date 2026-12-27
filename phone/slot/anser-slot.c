/* anser-slot: which of the phone's two systems starts next.
 *
 *   anser-slot            say which slot is set
 *   anser-slot a|b        set it
 *   anser-slot a DEVICE   the same on another disk, or on a copy in a file
 *
 * The Xperia XA2's start-up program keeps the choice in the disk's partition
 * table: each pair name_a/name_b has an "active" mark, and the type of the pair's
 * inactive half is a fixed "not in use" value. qbootctl can't change it here: it
 * insists on a dtbo partition, which this phone doesn't have.
 *
 * Only those marks change, so b and then a again gives the first table back,
 * byte for byte. Both copies of the table must be sound and alike before
 * anything is written; the spare copy is written first; and what was written is
 * read back, with the old table put back if it differs.
 */
#define _GNU_SOURCE
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <linux/fs.h>
#include <unistd.h>

#define SECTOR 512
#define ENTRY 128
#define MAX_ENTRIES 128
#define FLAGS 54            /* the slot marks' byte in an entry */
#define ACTIVE 0x04
#define FRESH 0x3b          /* first choice, seven tries, not proven yet */

static const uint8_t UNUSED[16] = {0xd4, 0x6c, 0x03, 0x77, 0xd5, 0x03, 0xbb, 0x42,
                                   0x8e, 0xd1, 0x37, 0xe5, 0xa8, 0x8b, 0xaa, 0x34};

struct table { uint64_t at, list_at; uint8_t head[SECTOR]; uint8_t list[MAX_ENTRIES * ENTRY]; uint32_t n; };

static int fail(const char *why) { fprintf(stderr, "anser-slot: %s\n", why); return 1; }
static uint32_t u32(const uint8_t *p) { uint32_t v; memcpy(&v, p, 4); return v; }
static uint64_t u64(const uint8_t *p) { uint64_t v; memcpy(&v, p, 8); return v; }

static uint32_t crc(const uint8_t *p, size_t n) {
  uint32_t c = ~0u;
  while (n--) {
    c ^= *p++;
    for (int k = 0; k < 8; k++) c = c >> 1 ^ (0xedb88320u & -(c & 1));
  }
  return ~c;
}

static uint32_t head_crc(const struct table *t) {
  uint8_t h[SECTOR];
  memcpy(h, t->head, SECTOR);
  memset(h + 16, 0, 4);
  return crc(h, u32(t->head + 12));
}

static int whole(int fd, void *p, size_t n, uint64_t at, int out) {
  uint8_t *b = p;
  while (n) {
    ssize_t r = out ? pwrite(fd, b, n, at) : pread(fd, b, n, at);
    if (r <= 0) return -1;
    b += r; n -= r; at += r;
  }
  return 0;
}

static int load(int fd, struct table *t, uint64_t at) {
  memset(t, 0, sizeof *t);
  t->at = at;
  if (whole(fd, t->head, SECTOR, at * SECTOR, 0) || memcmp(t->head, "EFI PART", 8)) return -1;
  uint32_t size = u32(t->head + 12);
  t->n = u32(t->head + 80);
  t->list_at = u64(t->head + 72);
  if (size < 92 || size > SECTOR || u64(t->head + 24) != at || u32(t->head + 84) != ENTRY || !t->n || t->n > MAX_ENTRIES) return -1;
  if (head_crc(t) != u32(t->head + 16)) return -1;
  if (whole(fd, t->list, t->n * ENTRY, t->list_at * SECTOR, 0)) return -1;
  return crc(t->list, t->n * ENTRY) == u32(t->head + 88) ? 0 : -1;
}

static int store(int fd, struct table *t) {
  return whole(fd, t->list, t->n * ENTRY, t->list_at * SECTOR, 1) || whole(fd, t->head, SECTOR, t->at * SECTOR, 1) || fsync(fd);
}

static void seal(struct table *t) {
  uint32_t c = crc(t->list, t->n * ENTRY);
  memcpy(t->head + 88, &c, 4);
  c = head_crc(t);
  memcpy(t->head + 16, &c, 4);
}

static void name_of(const uint8_t *e, char *s) {
  int i = 0;
  for (; i < 36 && e[56 + 2 * i]; i++) s[i] = e[57 + 2 * i] ? '?' : e[56 + 2 * i];
  s[i] = 0;
}

static uint8_t *find(struct table *t, const char *name) {
  char s[37];
  for (uint32_t i = 0; i < t->n; i++) { name_of(t->list + i * ENTRY, s); if (!strcmp(s, name)) return t->list + i * ENTRY; }
  return 0;
}

/* The slot that is set, or 0 if the marks make no sense. */
static char current(struct table *t) {
  uint8_t *a = find(t, "boot_a"), *b = find(t, "boot_b");
  if (!a || !b || !(a[FLAGS] & ACTIVE) == !(b[FLAGS] & ACTIVE)) return 0;
  return a[FLAGS] & ACTIVE ? 'a' : 'b';
}

static int change(struct table *t, char to) {
  char s[37], from = to == 'a' ? 'b' : 'a';
  int pairs = 0;
  for (uint32_t i = 0; i < t->n; i++) {
    uint8_t *on = t->list + i * ENTRY, *off, type[16];
    name_of(on, s);
    size_t l = strlen(s);
    if (l < 3 || s[l - 2] != '_' || s[l - 1] != to) continue;
    s[l - 1] = from;
    if (!(off = find(t, s))) continue;
    /* Some pairs (oem, rdimage…) never follow the slot: they stay as they are. */
    if (memcmp(on, UNUSED, 16) || !memcmp(off, UNUSED, 16) || on[FLAGS] & ACTIVE || !(off[FLAGS] & ACTIVE)) continue;
    memcpy(type, on, 16); memcpy(on, off, 16); memcpy(off, type, 16);
    s[l - 2] = 0;
    /* Slot B gets its tries back; the marks of A, the proven one, stay. */
    if (!strcmp(s, "boot")) (to == 'b' ? on : off)[FLAGS] = FRESH;
    on[FLAGS] |= ACTIVE; off[FLAGS] &= ~ACTIVE;
    pairs++;
  }
  seal(t);
  return pairs;
}

int main(int argc, char **argv) {
  const char *disk = argc > 2 ? argv[2] : "/dev/mmcblk0";
  char to = argc > 1 ? argv[1][0] : 0;  /* "" only asks */
  static struct table one, two, old_one, old_two, now;
  uint64_t size = 0;
  if (to && ((to != 'a' && to != 'b') || argv[1][1])) return fail("use: anser-slot [a|b] [disk]");
  int fd = open(disk, (to ? O_RDWR : O_RDONLY) | O_CLOEXEC);
  if (fd < 0) return fail("can't open the disk");
  if (ioctl(fd, BLKGETSIZE64, &size)) size = lseek(fd, 0, SEEK_END);
  if (load(fd, &one, 1)) return fail("the partition table is not sound, nothing changed");
  if (load(fd, &two, size / SECTOR - 1) || one.n != two.n || memcmp(one.list, two.list, one.n * ENTRY))
    return fail("the spare partition table is not sound, nothing changed");
  char is = current(&one);
  if (!is) return fail("no slot is set, nothing changed");
  if (!to || to == is) { printf("%c\n", is); return 0; }

  old_one = one; old_two = two;
  int pairs = change(&one, to);
  change(&two, to);
  if (pairs < 2 || current(&one) != to || memcmp(one.list, two.list, one.n * ENTRY)) return fail("unexpected marks, nothing changed");
  int bad = store(fd, &two) || store(fd, &one);
  ioctl(fd, BLKFLSBUF, 0);
  posix_fadvise(fd, 0, 0, POSIX_FADV_DONTNEED);
  bad = bad || load(fd, &now, 1) || memcmp(now.list, one.list, one.n * ENTRY) || load(fd, &now, two.at) || memcmp(now.list, two.list, two.n * ENTRY);
  if (bad) {
    int worse = store(fd, &old_two) | store(fd, &old_one);
    return fail(worse ? "writing failed, and so did putting the old table back" : "writing failed, the old table is back");
  }
  printf("%c\n", to);
  return 0;
}

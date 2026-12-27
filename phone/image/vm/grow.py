#!/usr/bin/env python3
"""Moves the spare partition table to the end of a disk file, like sgdisk -e but without waiting for the drive."""
import struct, sys, zlib
f = open(sys.argv[1], 'r+b'); n = f.seek(0, 2) // 512; f.seek(512); h = bytearray(f.read(512)); f.seek(1024); l = f.read(128 * 128)
cnt = struct.unpack_from('<I', h, 80)[0]; l = l[:cnt * 128].ljust(128 * 128, b'\0')
def head(at, other, lst):
    b = bytearray(h); struct.pack_into('<QQ', b, 24, at, other); struct.pack_into('<Q', b, 48, n - 34); struct.pack_into('<Q', b, 72, lst); struct.pack_into('<I', b, 80, 128)
    struct.pack_into('<I', b, 88, zlib.crc32(l)); struct.pack_into('<I', b, 16, 0); struct.pack_into('<I', b, 16, zlib.crc32(b[:92])); return bytes(b)
f.seek(512); f.write(head(1, n - 1, 2) + l); f.seek((n - 33) * 512); f.write(l + head(n - 1, 1, n - 33)); f.close()

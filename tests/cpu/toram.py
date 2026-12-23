# Copied from the V32toC project (tests/toram.py).
# toram.py PROG.vbin > LOADER.asm: a cartridge that copies PROG to RAM and runs it there.
# Immediates that point into PROG (jump targets, data) are moved with it.
import struct, sys
AT = 0x100000
b = open(sys.argv[1], 'rb').read()
n = struct.unpack_from('<I', b, 8)[0]
w = list(struct.unpack_from('<%dI' % n, b, 12))
i = 0
while i < n:
    if w[i] & 0x02000000 and i + 1 < n:
        if 0x20000000 <= w[i + 1] < 0x20000000 + n:
            w[i + 1] += AT - 0x20000000
        i += 2
    else:
        i += 1
print('MOV R12, __blob\nMOV R13, 0x%X\nMOV R11, %d\nMOVS' % (AT, n))
print('MOV R11, 0\nMOV R12, 0\nMOV R13, 0\nMOV R0, 0x%X\nJMP R0\n__blob:' % AT)
for v in w:
    print('integer 0x%08X' % v)

; Copied from the V32toC project (tests/errbios.asm).
JMP __handler
HLT
HLT
JMP 0x20000000
__handler:
MOV [0x100], R0
MOV [0x101], R1
MOV [0x102], R2
MOV [0x103], R3
MOV [0x104], SP
MOV [0x105], BP
HLT

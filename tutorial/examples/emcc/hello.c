#include <stdio.h>
int main(int argc, char **argv)
{
    printf("hello from C, %d argument(s), a pointer is %zu bytes\n", argc - 1, sizeof argv);
    return 0;
}

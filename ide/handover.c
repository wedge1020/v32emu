// v32cs and V32BASIC start v32cc when they have written the C, and v32opt sometimes starts itself again with one more option. A browser has no processes, so this stands in for fork() and execvp() (see the
// Makefile): the command line goes into obj/next, an argument a line, and the tool ends. ide/build.js runs the next one with it.
#include <stdio.h>
#include <stdlib.h>
int ide_fork(void) { return 0; }                       // "the child", which goes on to execvp()
int ide_waitpid(int pid, int *status, int options) { (void)pid; (void)options; *status = 0; return 0; }
int ide_execvp(const char *file, char *const *argv)
{
    FILE *f = fopen("obj/next", "w");
    (void)file;
    if (!f) return -1;
    for (argv++; *argv; argv++) fprintf(f, "%s\n", *argv);
    fclose(f);
    exit(0);
}

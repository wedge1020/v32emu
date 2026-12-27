// v32csharp and V32BASIC start v32cc when they have written the C, and v32opt sometimes starts itself again with one more option. A browser has no processes, so this stands in for fork() and execvp() (see the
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
// v32c++ reads what a library's members define in a second run of itself, through popen(). Here the command goes into obj/scan.cmd and the tool ends; ide/build.js does that run, and starts
// this one again with what it said in obj/scan.out and its status in obj/scan.status.
FILE *ide_popen(const char *command, const char *mode)
{
    FILE *f = fopen("obj/scan.out", "r");
    int quoted = 0, argument = 0;
    (void)mode;
    if (f) return f;
    f = fopen("obj/scan.cmd", "w");
    if (!f) return NULL;
    for (const char *p = command; *p; p++) {           // 'an argument' 'another', as archive.c writes them for a shell; the first is the program
        if (*p == '\'') quoted = !quoted;
        else if (!quoted && *p == '\\' && p[1]) { p++; if (argument) fputc(*p, f); }
        else if (!quoted && *p == ' ') { if (argument++) fputc('\n', f); }
        else if (argument) fputc(*p, f);
    }
    fputc('\n', f);
    fclose(f);
    exit(0);
}
int ide_pclose(FILE *stream)
{
    int status = 1;
    FILE *f = fopen("obj/scan.status", "r");
    fclose(stream);
    if (f) { if (fscanf(f, "%d", &status) != 1) status = 1; fclose(f); }
    return status;
}

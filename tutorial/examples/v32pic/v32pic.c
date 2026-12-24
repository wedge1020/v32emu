/* v32pic: a tiny language for moving pictures, translated to C for v32cc. It exists to be added to the IDE: see
 * tutorial/16-adding-a-language.md. What a translator has to do for the IDE is all here, and nothing else:
 *   - run as  v32pic FILE.pic -o FILE.c  , read and write files, leave with 0 or 1
 *   - say what is wrong as  FILE:LINE:COLUMN: error: TEXT
 *   - write #line, so that v32cc's messages and the debugger speak of the .pic file
 *
 *   # a comment                     background R G B      color R G B
 *   let NAME = EXPRESSION           box X, Y, WIDTH, HEIGHT      text X, Y, "TEXT"
 *   frame                           what follows is done 60 times a second, what is before it once
 *   when EXPRESSION: STATEMENT      an expression is C's: names, whole numbers, + - * / % ( ) < > <= >= == != && || !
 */
#include <ctype.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define VERSION "20261224-dev"

static const char *file;
static char  line[1024], names[128][32];
static int   number, errors, count, framed;
static FILE *out;

static void wrong(const char *at, const char *text, ...)
{
    va_list a;
    fprintf(stderr, "%s:%d:%d: error: ", file, number, (int)(at - line) + 1);
    va_start(a, text); vfprintf(stderr, text, a); va_end(a);
    fputc('\n', stderr);
    errors++;
}
static const char *blanks(const char *s) { while (*s == ' ' || *s == '\t') s++; return s; }
static int word(const char **s, char *to, int size)                 /* a name; its length, or 0 */
{
    const char *p = blanks(*s); int n = 0;
    if (!isalpha((unsigned char)*p)) return 0;
    while (isalnum((unsigned char)p[n]) || p[n] == '_') { if (n < size - 1) to[n] = p[n]; n++; }
    to[n < size ? n : size - 1] = 0;
    *s = p + n;
    return n;
}
static int known(const char *name) { for (int i = 0; i < count; i++) if (!strcmp(names[i], name)) return 1; return 0; }

/* An expression goes to C as it is, up to one of `ends` outside of parentheses; only its names are checked. */
static const char *expression(const char *s, const char *ends, char *to)
{
    int deep = 0; const char *start = s = blanks(s);
    while (*s && !(deep == 0 && strchr(ends, *s))) {
        char name[32]; const char *p = s;
        if (isalpha((unsigned char)*s)) {
            word(&s, name, sizeof name);
            if (!known(name)) wrong(p, "there is no `%s` yet: let %s = 0", name, name);
            to += sprintf(to, "pic_%s", name);
            continue;
        }
        if (*s == '(') deep++;
        if (*s == ')' && --deep < 0) { wrong(s, "this ) closes nothing"); break; }
        if (!isdigit((unsigned char)*s) && !strchr(" \t+-*/%()<>=!&|", *s)) { wrong(s, "`%c` is not part of an expression", *s); break; }
        if (*s == '/' && (s[1] == '/' || s[1] == '*')) { wrong(s, "a comment begins with #"); break; }
        if (*s == '=' && s[1] != '=') { wrong(s, "== compares"); break; }
        if (strchr("=!<>", *s) && s[1] == '=') *to++ = *s++;
        *to++ = *s++;
    }
    if (deep > 0) wrong(start, "a ( is not closed");
    if (s == start) wrong(start, "an expression is missing here");
    *to = 0;
    return s;
}
static const char *list(const char *s, int n, const char *between, char to[][1024])     /* n expressions */
{
    for (int i = 0; i < n; i++) {
        s = expression(s, *between == ' ' ? " \t#" : ",#", to[i]);
        if (i < n - 1 && *between == ',') { if (*s == ',') s++; else { wrong(s, "a comma and %d more are missing", n - 1 - i); return NULL; } }
    }
    return s;
}
static void end(const char *s) { if (s && *(s = blanks(s)) && *s != '#') wrong(s, "nothing more is expected here"); }

static void statement(const char *s)
{
    static char e[4][1024]; char what[32], name[32]; const char *at = s = blanks(s);
    if (!*s || *s == '#') return;
    if (!word(&s, what, sizeof what)) { wrong(at, "a statement begins with a word"); return; }
    if (!strcmp(what, "let")) {
        const char *n = blanks(s);
        if (!word(&s, name, sizeof name)) { wrong(n, "let what?"); return; }
        s = blanks(s);
        if (*s != '=') { wrong(s, "an = is missing"); return; }
        s = expression(s + 1, "#", e[0]);                            /* before the name is known: let x = x + 1 needs an x */
        if (!known(name)) {
            if (framed) { wrong(n, "`%s` has to begin before `frame`", name); return; }
            if (count == 128) { wrong(n, "too many names"); return; }
            strcpy(names[count++], name);
            fprintf(out, "int pic_%s; ", name);
        }
        fprintf(out, "pic_%s = %s;\n", name, e[0]);
    } else if (!strcmp(what, "color") || !strcmp(what, "background")) {
        s = list(s, 3, " ", e);
        fprintf(out, *what == 'c' ? "set_multiply_color( make_color_rgb( %s, %s, %s ) );\n" : "clear_screen( make_color_rgb( %s, %s, %s ) );\n", e[0], e[1], e[2]);
    } else if (!strcmp(what, "box")) {
        s = list(s, 4, ",", e);
        fprintf(out, "pic_box( %s, %s, %s, %s );\n", e[0], e[1], e[2], e[3]);
    } else if (!strcmp(what, "text")) {
        s = list(s, 2, ",", e);
        if (!s) return;
        s = blanks(*s == ',' ? s + 1 : s);
        const char *q = *s == '"' ? strchr(s + 1, '"') : NULL;
        if (!q) { wrong(s, "a \"text\" is missing"); return; }
        fprintf(out, "print_at( %s, %s, %.*s );\n", e[0], e[1], (int)(q + 1 - s), s);
        s = q + 1;
    } else if (!strcmp(what, "when")) {
        s = expression(s, ":#", e[0]);
        if (*s != ':') { wrong(s, "a : is missing"); return; }
        if (!strncmp(blanks(s + 1), "let ", 4)) { char t[32]; const char *p = blanks(s + 1) + 4; if (word(&p, t, sizeof t) && !known(t)) { wrong(s + 1, "`%s` has to begin outside of when", t); return; } }
        fprintf(out, "if( %s ) ", e[0]);
        statement(s + 1);
        return;
    } else if (!strcmp(what, "frame")) {
        if (framed++) { wrong(at, "there is one `frame` already"); return; }
        fprintf(out, "while( true ) {\n");
    } else { wrong(at, "`%s` is not a statement: let, color, background, box, text, when, frame", what); return; }
    end(s);
}

int main(int argc, char **argv)
{
    const char *to = NULL;
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "--version")) { puts("v32pic " VERSION); return 0; }
        if (!strcmp(argv[i], "-o") && i + 1 < argc) to = argv[++i];
        else if (argv[i][0] != '-' && !file) file = argv[i];
        else { fprintf(stderr, "v32pic: error: unknown option %s\n", argv[i]); return 1; }
    }
    if (!file || !to) { fputs("usage: v32pic FILE.pic -o FILE.c\n", stderr); return 1; }
    FILE *in = fopen(file, "r");
    if (!in) { fprintf(stderr, "v32pic: error: cannot read %s\n", file); return 1; }
    if (!(out = fopen(to, "w"))) { fprintf(stderr, "v32pic: error: cannot write %s\n", to); return 1; }
    fputs("#include \"video.h\"\n#include \"time.h\"\n"
          "void pic_box( int x, int y, int w, int h ) {\n"
          "    select_texture( -1 ); select_region( 256 );          // the BIOS: one white pixel\n"
          "    set_drawing_scale( w, h ); draw_region_zoomed_at( x, y );\n}\n"
          "void main( void ) {\n", out);
    while (fgets(line, sizeof line, in)) {
        number++;
        line[strcspn(line, "\r\n")] = 0;
        if (!*blanks(line) || *blanks(line) == '#') continue;
        fprintf(out, "#line %d \"%s\"\n", number, file);
        statement(line);
    }
    if (framed) fputs("end_frame(); }\n", out);
    fputs("}\n", out);
    fclose(in);
    if (fclose(out)) { fprintf(stderr, "v32pic: error: cannot write %s\n", to); return 1; }
    if (errors) { remove(to); fprintf(stderr, "%d error%s\n", errors, errors == 1 ? "" : "s"); }
    return errors ? 1 : 0;
}

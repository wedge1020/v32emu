// The texts of the program in the user's language: T("English"). See host/lang.c
#ifndef LANG_H
#define LANG_H
const char *T(const char *english);
#define T_(s) s                                        // a text that goes through T() later: for tools/lang.py
void lang_use(const char *name);                       // "es", "fr_FR.UTF-8"...: a language that is not here is English
#endif

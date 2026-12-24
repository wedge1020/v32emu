#ifndef V32EMU_TRACE_H
#define V32EMU_TRACE_H
#include <stdbool.h>
// V32TRACE recording: v32sim's recorder (src/v32trace.c, spec in its docs/V32TRACE-SPEC.md) with the keys of
// the DesktopEmulator patch. The translator's NAME.v32trace.meta and NAME.labels.txt lie beside NAME.v32.
int  trace_option(int argc, char **argv, int i);   // arguments used, 0 = not one of these
const char *trace_help(void);                      // the options, for --help
void trace_folder(const char *dir);                // where recordings go without --v32trace=PREFIX
void trace_before_power_on(const char *cart);      // ends the session, and sets the next one up if recording is on
const char *trace_after_power_on(void);            // something to tell the user, or NULL
const char *trace_toggle(const char *cart);        // F7
const char *trace_marker(void);                    // F8
void trace_quit(void);
bool trace_recording(void);
#endif

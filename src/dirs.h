#ifndef TRACKER_DIRS_H
#define TRACKER_DIRS_H

#include <stddef.h>

#ifndef KOMUTRACKER_STATE_DIR
#define KOMUTRACKER_STATE_DIR "komutracker"
#endif

int dirs_device_path(char *out, size_t size);
int dirs_token_path(char *out, size_t size);
int dirs_profile_path(char *out, size_t size);
int dirs_event_store_path(char *out, size_t size);
int dirs_create_parent(const char *path);

#endif

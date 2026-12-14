---
"any2orca": patch
---

Other: **The zip reader is fflate 0.8.4.** It refuses a file whose zip directory claims more data than the file holds before anything is unpacked, so a crafted file like that now gets the message for a damaged download instead of the "too large" or "zip bomb" message. Its release notes also list a fix for a hang on some broken zip files. No converted file changes: on 484 test projects it reads and writes the same bytes as before.

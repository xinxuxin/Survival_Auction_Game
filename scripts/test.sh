#!/bin/sh
# Run the test suite. With only the Command Line Tools installed (no full Xcode),
# SwiftPM does not find the Swift Testing framework on its own, so point it there.
set -e
CLT=/Library/Developer/CommandLineTools/Library/Developer
if xcode-select -p 2>/dev/null | grep -q CommandLineTools && [ -d "$CLT/Frameworks/Testing.framework" ]; then
  exec swift test \
    -Xswiftc -F -Xswiftc "$CLT/Frameworks" \
    -Xlinker -F -Xlinker "$CLT/Frameworks" \
    -Xlinker -rpath -Xlinker "$CLT/Frameworks" \
    -Xlinker -rpath -Xlinker "$CLT/usr/lib" "$@"
fi
exec swift test "$@"

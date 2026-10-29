# Architecture

- Compile user source with the pinned official Luau compiler rather than a partial parser to preserve grammar and semantics.
- Interpret bytecode using the pinned Fiu-derived runtime without loadstring for restricted hosts.
- Encrypt payloads with Node ChaCha20-Poly1305 and authenticate them in the bundled portable Luau decoder before deserialization to reject corrupted envelopes.
- Use 13-bit Poly1305 limbs to keep multiplication intermediates exact under Luau floating-point arithmetic.
- Keep authenticated decoding mandatory and optional defensive checks separate so disabling a UI option cannot silently disable AEAD.
- Keep frontend in three self-contained files and connect to a loopback-only Node server because official native compiler binaries cannot run in static HTML.
- Execute compilation in a bounded worker without executing input source to keep the HTTP process responsive.
- Verify pinned downloads and use temporary build directories to avoid toolchain drift and leaked intermediate code.
- Use darklua lexical variable renaming and token-aware internal field randomization to preserve scope and single-line emission.

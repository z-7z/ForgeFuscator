# Architecture

- Compile user source with the pinned official Luau compiler rather than a partial parser to preserve grammar and semantics.
- Couple the compiler output strictly to bytecode version 14; unknown versions must fail before packaging to prevent silent interpreter drift.
- Load the encrypted Fiu-derived runtime lazily with source loadstring by default; explicitly embed it for restricted hosts, and propagate user errors without VM-branded wrapping.
- Represent masked bytes with randomized URL-safe radix-64 to reduce punctuation and escape expansion without replacing authenticated encryption.
- Run Hybrid ordinary code through a trusted native bytecode adapter when available, otherwise authenticated source loadstring; never silently interpret ordinary Hybrid code.
- Encrypt payloads with Node ChaCha20-Poly1305 and authenticate them in the bundled portable Luau decoder before deserialization to reject corrupted envelopes.
- Use 13-bit Poly1305 limbs to keep multiplication intermediates exact under Luau floating-point arithmetic.
- Keep authenticated decoding mandatory and optional defensive checks separate so disabling a UI option cannot silently disable AEAD.
- Keep frontend in three self-contained files and connect to a loopback-only Node server because official native compiler binaries cannot run in static HTML.
- Execute compilation in a bounded worker without executing input source to keep the HTTP process responsive.
- Verify pinned downloads and use temporary build directories to avoid toolchain drift and leaked intermediate code.
- Use darklua lexical variable renaming and token-aware internal field randomization to preserve scope and single-line emission.

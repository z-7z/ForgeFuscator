# Verification

- Official Luau 0.744, bytecode 14, darklua v0.19.0, Node.js 22, Linux x64.
- 43 automated tests pass: the original 21 language/VM tests, 16 authenticated-encryption checks, and 6 options/hook checks.
- AEAD checks include lengths 0, 1, 15, 16, 17, 63, 64, 65, 1024, and 8192 bytes; altered ciphertext, key, nonce, and tag; malformed nonce; and a fixed vector independently generated with Python cryptography ChaCha20Poly1305.
- All altered-envelope cases are rejected before plaintext execution. Native standard-library functions pass Anti Hook; a Luau wrapper replacing string.byte is detected and user code does not execute.
- Original semantic fixtures still execute with explicit expected results, covering types, generics, interpolation, closures, recursion, nil returns, iteration, operators, coroutines, vectors, and buffers.
- Generated output remains one physical line, without original decoder identifiers or Lua comments.
- Browser end-to-end check: entered typed Luau, enabled Anti Hook, obfuscated, downloaded protected.luau, verified downloaded bytes, executed the downloaded output with official Luau, and observed result=42.
- Invalid Luau shows compiler errors and editing the source disables the previous output download. Browser reported no JavaScript errors.
- Desktop 1280px and mobile 390px layouts were inspected visually; mobile page has no horizontal document overflow. Code and output scroll internally.
- Frontend contains exactly index.html, app.js, and style.css, without external dependencies. It connects to the bundled local-only Node server; HTML alone cannot invoke the native Luau compiler.
- Actual Roblox services and every hook mechanism are not verified. Embedded-key encryption is reversible by a capable analyst and does not provide secrecy from someone controlling the runtime. Optional checks are best effort, not an absolute anti-tamper or anti-hook guarantee.

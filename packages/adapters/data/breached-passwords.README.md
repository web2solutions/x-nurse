# Breached-password list (002/FR-027, AC-027.1)

`breached-passwords.sha1.txt` is the offline refusal list checked by the API when a
customer or operator password is set. The password never leaves the server: the API
hashes the candidate with SHA-1 and looks the digest up in this file.

## Source

- File: `xato-net-10-million-passwords-100000.txt` from
  [SecLists](https://github.com/danielmiessler/SecLists)
  (`Passwords/Common-Credentials/`), the 100,000 most common passwords of the
  Xato.net password compilation (breached-password corpus).
- License: [MIT](https://github.com/danielmiessler/SecLists/blob/master/LICENSE);
  the underlying password compilation is public breach data.
- Retrieved: 2026-12-06, commit `master` of the SecLists repository.
- The source file contains one blank line; it is not a password and was dropped.

## Derivation

Each of the 99,999 remaining passwords was hashed with SHA-1 (UTF-8, no salt, no
truncation), encoded as lowercase hexadecimal, deduplicated, and sorted
lexicographically, one digest per line. The sort lets the checker binary-search the
file. To regenerate after a source update:

```sh
node -e "const{createHash}=require('node:crypto');const{readFileSync,writeFileSync}=require('node:fs');\
const l=readFileSync('xato-net-10-million-passwords-100000.txt','utf8').split('\n').filter((x)=>x.length>0);\
const h=[...new Set(l.map((p)=>createHash('sha1').update(p,'utf8').digest('hex')))].sort();\
writeFileSync('breached-passwords.sha1.txt',h.join('\n')+'\n')"
```

## Check

```sh
node -e "const{createHash}=require('node:crypto');const{readFileSync}=require('node:fs');\
const s=new Set(readFileSync('breached-passwords.sha1.txt','utf8').split('\n'));\
console.log('123456 breached:', s.has(createHash('sha1').update('123456','utf8').digest('hex')))"
```

Must print `true`; `sha1("123456")` is `7c4a8d09ca3762af61e59520943dc26494f8941b`.

/** Run from the repository root before and after a read-only phase. Print the
 * commit, digest and changed paths as JSON. Optional literal repo paths narrow
 * the comparison to earlier writers' changes. Always reject staged work. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readlinkSync } from "node:fs";

const selection = ["--", ...process.argv.slice(2)];
const git = (...args) => execFileSync("git", ["--no-optional-locks", "--literal-pathspecs", ...args], { maxBuffer: 32 * 1024 * 1024 });
const paths = (...args) => git(...args, ...selection).toString().split("\0").filter(Boolean);
if (git("rev-parse", "--show-prefix").toString().trim()) throw new Error("Run from the repository root.");
const head = git("rev-parse", "--verify", "HEAD").toString().trim();
if (git("diff", "--cached", "--name-only", head).length) throw new Error("Stop: staged changes.");

const diff = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--ignore-submodules=none"];
const files = paths(...diff, "--name-only", "-z", head);
const hash = createHash("sha256").update(head).update(git(...diff, "--binary", head, ...selection));
// git diff does not include untracked files. Hash link targets as text, not the files they point at.
for (const path of paths("ls-files", "--others", "--exclude-standard", "-z")) {
  const stat = lstatSync(path);
  if (!stat.isFile() && !stat.isSymbolicLink()) throw new Error(`Cannot snapshot ${path}`);
  const content = stat.isSymbolicLink() ? readlinkSync(path, "buffer") : readFileSync(path);
  hash.update("\0").update(JSON.stringify([path, stat.mode, content.length])).update(content);
  files.push(path);
}
console.log(JSON.stringify({ head, digest: hash.digest("hex"), files }));

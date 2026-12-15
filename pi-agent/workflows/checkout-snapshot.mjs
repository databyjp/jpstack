/** Run from the repository root before and after a read-only phase. Print the
 * commit, digest and changed paths as JSON. Reject staged work. Include new
 * files without staging them or following untracked symlinks. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readlinkSync } from "node:fs";

const git = (...args) => execFileSync("git", ["--no-optional-locks", ...args], { maxBuffer: 32 * 1024 * 1024 });
const paths = (...args) => git(...args, "-z").toString().split("\0").filter(Boolean);
if (git("rev-parse", "--show-prefix").toString().trim()) throw new Error("Run from the repository root.");
const head = git("rev-parse", "--verify", "HEAD").toString().trim();
if (git("diff", "--cached", "--name-only", head).length) throw new Error("Stop: staged changes.");

const diff = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--ignore-submodules=none"];
const files = paths(...diff, "--name-only", head);
const hash = createHash("sha256").update(head).update(git(...diff, "--binary", head));
for (const path of paths("ls-files", "--others", "--exclude-standard")) {
  const stat = lstatSync(path);
  if (!stat.isFile() && !stat.isSymbolicLink()) throw new Error(`Cannot snapshot ${path}`);
  const content = stat.isSymbolicLink() ? readlinkSync(path, "buffer") : readFileSync(path);
  hash.update("\0").update(JSON.stringify([path, stat.mode, content.length])).update(content);
  files.push(path);
}
console.log(JSON.stringify({ head, digest: hash.digest("hex"), files }));

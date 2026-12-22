// The plan file's name, one check for the plugin and its scripts: {1..77} characters that need no escaping in a shell word, a
// URL or a git path, then .md, so 80 at most.
export const SAFE_FILE = /^[A-Za-z0-9._-]{1,77}\.md$/

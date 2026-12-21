## Summary

<!-- Briefly describe what this PR changes and why. -->
<!-- Related issue (if applicable): use "Closes #<id>" when this PR fully resolves it, or "Refs #<id>" for partial work. -->

## Type of Change

- [ ] Bug fix
- [ ] Gateway compatibility / `agy` wire-format update
- [ ] Documentation / examples
- [ ] Refactor / tests

## Checklist

- [ ] `npm test` passes locally on Node.js `>= 20`
- [ ] `src/shaper.js` remains zero-dependency (`node:*` built-ins only)
- [ ] Official `googleapis.com` traffic remains untouched
- [ ] No unredacted credentials are logged or committed
- [ ] Updated `README.md`, `README.zh-CN.md`, `test/shaper.test.js`, and `CHANGELOG.md` if options or wire behavior changed

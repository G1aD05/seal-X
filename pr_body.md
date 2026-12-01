## Summary

This PR includes three related fixes:

### 1. Fix tier name blurring on hover (user management table)
- **Root cause**: Tier gradient text classes (`.tier1-name` through `.tier8-name`) were applied to `<td>` elements, which have `background-color` changes on hover that interfered with `background-clip: text` rendering
- **Fix**: Moved tier class from `<td>` to inner `<span>` in `renderAdminUsersTable()` (main.js:2514-2520)

### 2. Tier 7/8 restructure
- **Tier 8 (Severity)**: New top tier with all event/moderation tools
- **Tier 7 (Administrator+)**: Renamed from Tier 7, keeps Tier 6 Frontman permissions + can grant/revoke Frontman rank
- **Tier 6 (Frontman)**: Unchanged
- Updated: `server.js` (isTier8, requireTier8, CACHED_TIER8, all tier checks, isAdmin, profile, signup lock, ghost mode, user deletion), `tier7.js`, `tier7.js` (client), `style.css` (new `.tier8-name` neon glow, updated `.tier7-name` purple-pink)

### 3. Fix modal animation replay on typing
- **Root cause**: CSS selector `.modal-overlay:not(.hidden) > .modal` re-triggered animation on every autofill/focus event
- **Fix**: Changed to explicit `.modal-opening` class added/removed via JS with 300ms timeout
- Updated: `openAuth()`, `showPopupModal()`, `openSettings()`, `openAdmin()` to add class; `closeAuth()`, `dismissPopup()`, `closeSettings()`, `closeAdmin()` to remove class
- Added `-webkit-autofill` prevention styles

---

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

🤖 Generated with [Claude Code](https://claude.com/claude-code)
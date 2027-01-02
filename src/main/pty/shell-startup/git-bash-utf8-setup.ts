// Git Bash inherits OEM codepage; select UTF-8 before TUIs write bytes, keep startup working if
// chcp.com is missing, and clear chcp's CJK screen-fill only when leaving CP 932/936/949/950.
export const GIT_BASH_UTF8_SETUP_COMMAND =
  'cp=$(chcp.com 2>/dev/null); case "${cp//[!0-9]/}" in 65001) ;; 932|936|949|950) chcp.com 65001 >/dev/null 2>&1; printf \'\\033[2J\\033[H\' ;; *) chcp.com 65001 >/dev/null 2>&1 ;; esac'

/** The rcfile's form: only on Git Bash, and its code-page variable does not stay in the shell. */
export const GIT_BASH_UTF8_RCFILE_LINE = `[[ -n "\${MSYSTEM:-}" && -z "\${WSL_DISTRO_NAME:-}" ]] && { ${GIT_BASH_UTF8_SETUP_COMMAND}; unset cp; }`

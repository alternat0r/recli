package shell

import (
	"os"
	"strings"
)

// bashHook is run by Bash before each prompt, from the PROMPT_COMMAND variable.
// It prints the banner once, reports the command that ran, with how it ended,
// and says which folder the shell is in. NONCE stops other output posing as a
// command. TOWINDOWS turns the folder into one Windows understands.
const bashHook = `__recli_code=$?
if [ -z "$__recli_on" ]; then __recli_on=1; export -n PROMPT_COMMAND
if [ -n "$RECLI_AI" ]; then __recli_answers=$RECLI_AI; unset RECLI_AI
# Recli presses this to have an AI's answer printed under the question typed.
__recli_ai() {
local LC_ALL=C at=0 part tries=0
printf '\033]7777;NONCE;ai\033\\$ %s\n' "$READLINE_LINE"
while [ $tries -lt 4000 ]; do
part=$(tail -c +$((at + 1)) "$__recli_answers" 2>/dev/null; printf x); part=${part%x}
at=$((at + ${#part}))
printf %s "${part%$'\004'}"
case $part in *$'\004') break;; esac
sleep 0.1; tries=$((tries + 1))
done
READLINE_LINE= READLINE_POINT=0
}
bind -x '"\e[24;7~": __recli_ai'
fi
fi
if [ -n "$RECLI_BANNER" ]; then printf '%s\n' "$RECLI_BANNER"; unset RECLI_BANNER; fi
__recli_line=$(HISTTIMEFORMAT= builtin history 1)
__recli_number=
if [[ $__recli_line =~ ^[[:space:]]*([0-9]+)\*?[[:space:]]+(.*)$ ]]; then __recli_number=${BASH_REMATCH[1]}; fi
if [ -n "$__recli_last" ] && [ -n "$__recli_number" ] && [ "$__recli_number" != "$__recli_last" ]; then
printf '\033]7777;NONCE;b;%s;%s\033\\' "$__recli_code" "$(printf %s "${BASH_REMATCH[2]}" | base64 | tr -d '\n')"
fi
__recli_last=${__recli_number:-0}
printf '\033]9;9;%s\033\\' "$(TOWINDOWS "$PWD" 2>/dev/null)"`

// bash gives the options and variables for the two sorts of Bash.
func bash(shell, nonce string, banner []string) (args, env []string) {
	convert := "wslpath -w"
	if shell == "gitbash" {
		convert = "cygpath -w"
		args = []string{"--login", "-i"}
		env = []string{"CHERE_INVOKING=1"} // or the login moves to the home folder
	}
	hook := strings.NewReplacer("NONCE", nonce, "TOWINDOWS", convert).Replace(bashHook)
	env = append(env, "PROMPT_COMMAND="+hook, "RECLI_BANNER="+strings.Join(banner, "\n"))
	if shell == "wsl" {
		// Only the variables named here cross over into Linux.
		pass := "PROMPT_COMMAND/u:RECLI_BANNER/u:RECLI_AI/up"
		if already := os.Getenv("WSLENV"); already != "" {
			pass = already + ":" + pass
		}
		env = append(env, "WSLENV="+pass)
	}
	return args, env
}

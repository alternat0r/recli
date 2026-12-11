package shell

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
)

var plainToken = regexp.MustCompile(`^[0-9a-zA-Z-]{1,64}$`)

// PowerShell tells Recli, just before each prompt, what ran and where it is now.
// The messages are terminal control sequences, which are not shown. The user's
// own prompt is kept. NONCE stops other output posing as a command.
const powershellHook = `$global:__recliLast = $null
$global:__recliPrompt = $function:prompt
function global:prompt {
$ok = $global:?
$code = $global:LASTEXITCODE
$e = [char]27
$out = ''
try {
$h = Get-History -Count 1
# At the first prompt the newest entry is this script itself.
if ($null -eq $global:__recliLast) {
$global:__recliLast = [long]$h.Id
} elseif ($h -and $h.Id -ne $global:__recliLast) {
$global:__recliLast = $h.Id
$j = ConvertTo-Json -Compress @{command = $h.CommandLine; started = $h.StartExecutionTime.ToUniversalTime().ToString('o'); seconds = ($h.EndExecutionTime - $h.StartExecutionTime).TotalSeconds; failed = (-not $ok); exitCode = $(if ($ok -or $code -eq $global:__recliCode) { 0 } else { [int]$code })}
$out = $e + ']7777;NONCE;' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($j)) + $e + '\'
}
# The code stays until another program sets one, so only a new one is reported.
$global:__recliCode = $code
if ($PWD.Provider.Name -eq 'FileSystem') { $out += $e + ']9;9;' + $PWD.ProviderPath + $e + '\' }
} catch {}
$global:LASTEXITCODE = $code
if (-not $ok) { Write-Error 'recli' -ErrorAction Ignore }
$out + ((& $global:__recliPrompt) -join '')
}
if ($env:RECLI_AI) {
$global:__recliAnswers = $env:RECLI_AI
$env:RECLI_AI = $null
# Recli presses this to have an AI's answer printed under the question typed.
try { Set-PSReadLineKeyHandler -Chord 'Ctrl+Alt+F12' -ScriptBlock {
$line = $null; $at = 0
[Microsoft.PowerShell.PSConsoleReadLine]::GetBufferState([ref]$line, [ref]$at)
[Microsoft.PowerShell.PSConsoleReadLine]::RevertLine()
$e = [char]27
[Console]::Write($e + ']7777;NONCE;ai' + $e + '\')
[Console]::WriteLine($line)
try {
$file = New-Object IO.FileStream($global:__recliAnswers, 'Open', 'Read', 'ReadWrite')
$reader = New-Object IO.StreamReader($file)
$until = [DateTime]::UtcNow.AddMinutes(6)
while ([DateTime]::UtcNow -lt $until) {
$part = $reader.ReadToEnd()
if ($part) { [Console]::Write($part.TrimEnd([char]4)) }
# One character: PowerShell 7 finds this mark at the end of any text.
if ($part -and $part[$part.Length - 1] -eq [char]4) { break }
Start-Sleep -Milliseconds 60
}
$reader.Close()
} catch {}
[Microsoft.PowerShell.PSConsoleReadLine]::InvokePrompt($null, [Console]::CursorTop)
} } catch {}
}`

// Macro is a name that Command Prompt takes for a command line. The command may
// have no "&", "|", "<" or ">" outside quotes, which would be read while the
// macro is being made.
type Macro struct{ Name, Command string }

var macroName = regexp.MustCompile(`^[A-Za-z]{1,10}$`)

// Args gives the options and extra variables that make a shell print the
// banner, report its folder and, for PowerShell, report its commands. Command
// Prompt can only report the folder. The shell prints the banner itself, so that
// it is part of the console's own screen and survives being redrawn. It is
// handed over in variables, so that nothing in it is ever read as a command.
func Args(shell, nonce string, banner []string, macros ...Macro) (args, env []string, err error) {
	if !plainToken.MatchString(nonce) {
		return nil, nil, errors.New("bad token")
	}
	if shell == "gitbash" || shell == "wsl" {
		args, env = bash(shell, nonce, banner)
		return args, env, nil
	}
	if shell == "cmd" {
		var show, forget strings.Builder
		for i, line := range banner {
			name := fmt.Sprintf("RECLI_%d", i)
			// An unset variable would be printed by name, so none is left empty.
			env = append(env, name+"="+cmdEscape.Replace(line)+" ")
			fmt.Fprintf(&show, "echo(%%%s%%&", name)
			fmt.Fprintf(&forget, "set %s=&", name)
		}
		// A macro stands for the whole line typed, so nothing after its name is
		// ever read as a command.
		for i, macro := range macros {
			if !macroName.MatchString(macro.Name) {
				continue
			}
			name := fmt.Sprintf("RECLI_SAY%d", i)
			// "$" is the macro's own mark.
			env = append(env, name+"="+strings.ReplaceAll(macro.Command, "$", "$$"))
			fmt.Fprintf(&show, "doskey @%s=%%%s%%&", macro.Name, name)
			fmt.Fprintf(&forget, "set %s=&", name)
		}
		return []string{"/K", show.String() + forget.String() + `prompt $E]9;9;$P$E\%PROMPT%`}, env, nil
	}
	script := strings.ReplaceAll(powershellHook, "NONCE", nonce)
	if len(banner) > 0 {
		env = []string{"RECLI_BANNER=" + strings.Join(banner, "\n")}
		script = "Write-Host $env:RECLI_BANNER\n$env:RECLI_BANNER = $null\n" + script
	}
	// Encoding would hide the script from antivirus tools, which rightly mistrust that.
	return []string{"-NoExit", "-Command", script}, env, nil
}

// cmdEscape protects text that Command Prompt will read again after putting it
// in place of a variable.
var cmdEscape = strings.NewReplacer("^", "^^", "&", "^&", "|", "^|", "<", "^<", ">", "^>",
	"(", "^(", ")", "^)", `"`, `^"`, "\r", "", "\n", " ")

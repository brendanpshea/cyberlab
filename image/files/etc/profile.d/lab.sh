export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export TERM=xterm-256color EDITOR=nano PAGER=less LESS=-R
export HISTTIMEFORMAT='%F %T ' HISTSIZE=5000 HISTFILESIZE=5000
t=$(tty); t=${t#/dev/}
[ -r "/run/winsize.$t" ] && stty $(cat "/run/winsize.$t") 2>/dev/null
unset t
alias ls='ls --color=auto' ll='ls -l' grep='grep --color=auto'
if [ -n "$BASH_VERSION" ]; then
    shopt -s histappend
    PROMPT_COMMAND='history -a'
    if [ "$(id -u)" = 0 ]; then PS1='\[\e[1;31m\]\u@\h\[\e[0m\]:\[\e[1;34m\]\w\[\e[0m\]# '
    else PS1='\[\e[1;32m\]\u@\h\[\e[0m\]:\[\e[1;34m\]\w\[\e[0m\]\$ '; fi
fi

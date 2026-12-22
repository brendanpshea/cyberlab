// Windows-style network commands for a lab machine (machine key `windows: true`).
// installWindowsTools is a root script that puts them on the student's PATH only, so that setup
// scripts and checks, which run as root, keep the Linux commands of the same name (ping, arp, ...).
const script = String.raw`#!/bin/bash
# Windows-style network commands for lab machines (lab key: windows: true on a machine).
# One script, called by the name of the command (ipconfig, ping, tracert, ...). Each command
# reads the real state of this Linux machine and prints it the way Windows does.
# Rule for editing: no backticks and no dollar-brace in this file (it is carried in a JS string).
cmd=$(basename "$0" | tr 'A-Z' 'a-z' | sed 's/\.exe$//')
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
low() { printf '%s' "$1" | tr 'A-Z' 'a-z'; }
cards() { ip -o link show | awk -F': ' '$2 ~ /^eth[0-9]+(@|$)/ { sub(/@.*/, "", $2); print $2 }' | sort -V; }
label() { n=$(echo "$1" | sed 's/^eth//'); if [ "$n" = 0 ]; then echo "Ethernet"; else echo "Ethernet $((n + 1))"; fi; }
card_of() { want=$(low "$1"); for c in $(cards); do [ "$(low "$(label $c)")" = "$want" ] || [ "$c" = "$want" ] && { echo $c; return 0; }; done; return 1; }
mask() { awk -v p="$1" 'BEGIN { for (i = 0; i < 4; i++) { b = p >= 8 ? 8 : (p > 0 ? p : 0); p -= b; printf "%s%d", (i ? "." : ""), 256 - 2 ^ (8 - b) } }'; }
prefix() { awk -v m="$1" 'BEGIN { n = split(m, a, "."); p = 0; for (i = 1; i <= n; i++) { x = a[i]; while (x > 0) { p += x % 2; x = int(x / 2) } } print p }'; }
winmac() { echo "$1" | tr 'a-f:' 'A-F-'; }
mac_of() { cat /sys/class/net/$1/address 2>/dev/null; }
addrs() { ip -4 -o addr show dev "$1" 2>/dev/null | awk '{ print $4 }'; }
gateway_of() { ip -4 route show default dev "$1" 2>/dev/null | awk '{ print $3; exit }'; }
dns_servers() { awk '$1 == "nameserver" { print $2 }' /etc/resolv.conf 2>/dev/null; }
suffix() { awk '$1 == "search" || $1 == "domain" { print $2; exit }' /etc/resolv.conf 2>/dev/null; }
is_up() { [ "$(cat /sys/class/net/$1/carrier 2>/dev/null)" = 1 ]; }
has_dhcp() { pgrep -f "udhcpc.*$1" >/dev/null 2>&1 || [ -e /run/wincmd-dhcp-$1 ]; }
resolve() { if echo "$1" | grep -Eq '^[0-9]+(\.[0-9]+){3}$'; then echo "$1"; else getent ahostsv4 "$1" 2>/dev/null | awk '{ print $1; exit }'; fi; }
field() { awk -v l="$1" -v v="$2" 'BEGIN { for (i = length(l); i < 33; i++) l = l (i % 2 ? " " : "."); printf "   %s : %s\n", l, v }'; }

do_ipconfig() {
  arg=$(low "$1")
  case "$arg" in
    ""|/all) ;;
    /release) for c in $(cards); do has_dhcp $c && { sudo pkill -f "udhcpc.*$c"; sudo rm -f /run/wincmd-dhcp-$c; sudo ip -4 addr flush dev $c; }; done; do_ipconfig; return ;;
    /renew) for c in $(cards); do is_up $c || continue; if has_dhcp $c || [ -z "$(addrs $c)" ]; then sudo pkill -f "udhcpc.*$c"; if sudo udhcpc -i $c -n -q -t 4 -T 2 >/dev/null 2>&1; then sudo touch /run/wincmd-dhcp-$c; else printf '\nAn error occurred while renewing interface %s : unable to contact your DHCP server. Request has timed out.\n' "$(label $c)"; fi; fi; done; do_ipconfig; return ;;
    /flushdns) printf '\nWindows IP Configuration\n\nSuccessfully flushed the DNS Resolver Cache.\n'; return ;;
    /displaydns) printf '\nWindows IP Configuration\n\n'; awk '$1 !~ /^#/ && NF >= 2 && $1 !~ /:/ { printf "    %s\n    ----------------------------------------\n    Record Name . . . . . : %s\n    Record Type . . . . . : 1\n    A (Host) Record . . . : %s\n\n", $2, $2, $1 }' /etc/hosts; return ;;
    *) printf '\nError: unrecognized or incomplete command line.\n\nUSAGE:\n    ipconfig [/all | /release | /renew | /flushdns | /displaydns]\n'; return 1 ;;
  esac
  printf '\nWindows IP Configuration\n\n'
  if [ "$arg" = /all ]; then
    field "Host Name" "$(hostname)"; field "Primary Dns Suffix" "$(suffix)"; field "Node Type" "Hybrid"
    field "IP Routing Enabled" "$([ "$(cat /proc/sys/net/ipv4/ip_forward)" = 1 ] && echo Yes || echo No)"; field "WINS Proxy Enabled" "No"; echo
  fi
  for c in $(cards); do
    printf '\nEthernet adapter %s:\n\n' "$(label $c)"
    if ! is_up $c; then field "Media State" "Media disconnected"; field "Connection-specific DNS Suffix" "$(suffix)"
      [ "$arg" = /all ] && { field "Description" "Intel(R) Ethernet Connection"; field "Physical Address" "$(winmac $(mac_of $c))"; }
      continue; fi
    field "Connection-specific DNS Suffix" "$(suffix)"
    if [ "$arg" = /all ]; then
      field "Description" "Intel(R) Ethernet Connection"; field "Physical Address" "$(winmac $(mac_of $c))"
      field "DHCP Enabled" "$(has_dhcp $c && echo Yes || echo No)"; field "Autoconfiguration Enabled" "Yes"
    fi
    if [ -z "$(addrs $c)" ]; then field "Autoconfiguration IPv4 Address" "169.254.$(( 0x$(mac_of $c | cut -d: -f5) )).$(( 0x$(mac_of $c | cut -d: -f6) ))$([ "$arg" = /all ] && echo '(Preferred)')"; field "Subnet Mask" "255.255.0.0"; field "Default Gateway" ""
    else
      for a in $(addrs $c); do field "IPv4 Address" "$(echo $a | cut -d/ -f1)$([ "$arg" = /all ] && echo '(Preferred)')"; field "Subnet Mask" "$(mask $(echo $a | cut -d/ -f2))"; done
      field "Default Gateway" "$(gateway_of $c)"
    fi
    if [ "$arg" = /all ]; then
      first=1; for d in $(dns_servers); do if [ $first = 1 ]; then field "DNS Servers" "$d"; first=0; else printf '%39s%s\n' "" "$d"; fi; done
      field "NetBIOS over Tcpip" "Enabled"
    fi
  done
}

do_ping() {
  count=4; forever=0; size=32; wait=4; host=""
  while [ $# -gt 0 ]; do case "$(low "$1")" in
    -n|/n) count=$2; shift ;; -t|/t) forever=1 ;; -l|/l) size=$2; shift ;; -w|/w) wait=$(( ($2 + 999) / 1000 )); shift ;; -4|/4|-a|/a) ;;
    -c) printf 'Bad option %s. On Windows the number of pings is set with -n, for example: ping -n 2 ADDRESS\n' "$1"; return 1 ;;
    -*|/*) printf 'Bad option %s.\n\nUsage: ping [-t] [-n count] [-l size] [-w timeout] target_name\n' "$1"; return 1 ;;
    *) host=$1 ;; esac; shift; done
  [ -n "$host" ] || { printf '\nUsage: ping [-t] [-n count] [-l size] [-w timeout] target_name\n\nOptions:\n    -t             Ping the specified host until stopped (Ctrl+C).\n    -n count       Number of echo requests to send.\n    -l size        Send buffer size.\n    -w timeout     Timeout in milliseconds to wait for each reply.\n'; return 1; }
  echo "$count$size$wait" | grep -Eq '^[0-9]+$' || { echo "Bad value for an option."; return 1; }
  ip=$(resolve "$host"); [ -n "$ip" ] || { echo "Ping request could not find host $host. Please check the name and try again."; return 1; }
  if [ "$ip" = "$host" ]; then printf '\nPinging %s with %s bytes of data:\n' "$ip" "$size"; else printf '\nPinging %s [%s] with %s bytes of data:\n' "$host" "$ip" "$size"; fi
  sent=0; got=0; min=""; max=0; sum=0
  finish() {
    lost=$((sent - got)); printf '\nPing statistics for %s:\n    Packets: Sent = %d, Received = %d, Lost = %d (%d%% loss),\n' "$ip" $sent $got $lost $(( sent ? lost * 100 / sent : 0 ))
    [ $got -gt 0 ] && printf 'Approximate round trip times in milli-seconds:\n    Minimum = %dms, Maximum = %dms, Average = %dms\n' $min $max $((sum / got))
    [ $got -gt 0 ]; exit
  }
  trap 'printf "Control-C\n^C\n"; finish' INT
  while [ $forever = 1 ] || [ $sent -lt $count ]; do
    [ $sent -gt 0 ] && sleep 1
    out=$(command ping -n -c 1 -W "$wait" -s "$size" "$ip" 2>&1); sent=$((sent + 1))
    line=$(echo "$out" | grep -m1 'bytes from')
    if [ -n "$line" ]; then
      ms=$(echo "$line" | sed -n 's/.*time=\([0-9.]*\).*/\1/p'); ttl=$(echo "$line" | sed -n 's/.*ttl=\([0-9]*\).*/\1/p'); whole=$(echo "$ms" | awk '{ printf "%d", $1 + 0.5 }')
      got=$((got + 1)); sum=$((sum + whole)); [ -z "$min" ] || [ $whole -lt $min ] && min=$whole; [ $whole -gt $max ] && max=$whole
      if [ "$whole" -lt 1 ]; then printf 'Reply from %s: bytes=%s time<1ms TTL=%s\n' "$ip" "$size" "$ttl"; else printf 'Reply from %s: bytes=%s time=%sms TTL=%s\n' "$ip" "$size" "$whole" "$ttl"; fi
    elif echo "$out" | grep -q 'Destination Host Unreachable'; then printf 'Reply from %s: Destination host unreachable.\n' "$(echo "$out" | sed -n 's/^From \([0-9.]*\).*/\1/p' | head -1)"
    elif echo "$out" | grep -q 'Destination Net Unreachable'; then printf 'Reply from %s: Destination net unreachable.\n' "$(echo "$out" | sed -n 's/^From \([0-9.]*\).*/\1/p' | head -1)"
    elif echo "$out" | grep -qi 'unreachable'; then echo "PING: transmit failed. General failure."
    else echo "Request timed out."; fi
  done
  finish
}

do_tracert() {
  hops=30; names=1; host=""
  while [ $# -gt 0 ]; do case "$(low "$1")" in -d|/d) names=0 ;; -h|/h) hops=$2; shift ;; -w|/w) shift ;; -4|/4) ;; -*|/*) printf 'Invalid option %s.\n\nUsage: tracert [-d] [-h maximum_hops] target_name\n' "$1"; return 1 ;; *) host=$1 ;; esac; shift; done
  [ -n "$host" ] || { printf '\nUsage: tracert [-d] [-h maximum_hops] target_name\n\nOptions:\n    -d                 Do not resolve addresses to hostnames.\n    -h maximum_hops    Maximum number of hops to search for target.\n'; return 1; }
  ip=$(resolve "$host"); [ -n "$ip" ] || { echo "Unable to resolve target system name $host."; return 1; }
  if [ "$ip" = "$host" ]; then printf '\nTracing route to %s over a maximum of %s hops\n\n' "$ip" "$hops"; else printf '\nTracing route to %s [%s]\nover a maximum of %s hops:\n\n' "$host" "$ip" "$hops"; fi
  sudo traceroute -I -n -q 3 -w 2 -m "$hops" "$ip" 2>/dev/null | awk 'NR > 1 || $1 ~ /^[0-9]+$/ {
    if ($1 !~ /^[0-9]+$/) next
    hop = $1; who = ""; n = 0; note = ""
    for (i = 2; i <= NF; i++) {
      if ($i == "*") t[++n] = "   *   "
      else if ($i ~ /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/) who = $i
      else if ($i ~ /^![A-Z]/) note = $i
      else if ($(i + 1) == "ms") { ms = int($i + 0.5); t[++n] = (ms < 1 ? "  <1 ms" : sprintf("%4d ms", ms)); i++ }
    }
    for (i = n + 1; i <= 3; i++) t[i] = "   *   "
    if (who == "") who = "Request timed out."
    else if (note == "!H") who = who "  reports: Destination host unreachable."
    else if (note == "!N") who = who "  reports: Destination net unreachable."
    printf "%3d  %s  %s  %s  %s\n", hop, t[1], t[2], t[3], who
  }'
  printf '\nTrace complete.\n'
}

do_arp() {
  case "$(low "$1")" in
    -a|/a|-g|/g) for c in $(cards); do a=$(addrs $c | head -1 | cut -d/ -f1); [ -n "$a" ] || continue
        rows=$(ip -4 neigh show dev $c | awk '$2 == "lladdr" { print $1, $3, ($NF == "PERMANENT" ? "static" : "dynamic") }'); [ -n "$rows" ] || continue
        printf '\nInterface: %s --- 0x%x\n  Internet Address      Physical Address      Type\n' "$a" "$(cat /sys/class/net/$c/ifindex)"
        echo "$rows" | sort -t. -k1,1n -k2,2n -k3,3n -k4,4n | while read ip mac type; do printf '  %-21s %-21s %s\n' "$ip" "$(echo $mac | tr ':' '-')" "$type"; done
      done; [ -n "$(ip -4 neigh show | grep lladdr)" ] || echo "No ARP Entries Found." ;;
    -d|/d) if [ -z "$2" ] || [ "$2" = "*" ]; then sudo ip -4 neigh flush all; else for c in $(cards); do sudo ip neigh del "$2" dev $c 2>/dev/null; done; fi ;;
    -s|/s) [ -n "$3" ] || { echo "Usage: arp -s inet_addr eth_addr"; return 1; }; c=$(ip -4 route get "$2" 2>/dev/null | sed -n 's/.* dev \([^ ]*\).*/\1/p'); sudo ip neigh replace "$2" lladdr "$(echo $3 | tr '-' ':')" dev "$c" nud permanent ;;
    *) printf '\nDisplays and modifies the IP-to-Physical address translation tables used by\naddress resolution protocol (ARP).\n\nARP -a                      Displays current ARP entries.\nARP -d [inet_addr]          Deletes the host specified by inet_addr, or all hosts.\nARP -s inet_addr eth_addr   Adds a static entry.\n'; return 1 ;;
  esac
}

do_netstat() {
  flags=$(low "$*" | tr -d ' /-')
  case "$flags" in
    r) do_route print; return ;;
    ""|n|a|an|na|ano|aon|nao|noa|ona|oan|o|no|on|ao|oa) ;;
    *) printf '\nDisplays protocol statistics and current TCP/IP network connections.\n\nNETSTAT [-a] [-n] [-o] [-r]\n\n  -a   Displays all connections and listening ports.\n  -n   Displays addresses and port numbers in numerical form.\n  -o   Displays the owning process ID associated with each connection.\n  -r   Displays the routing table.\n'; return 1 ;;
  esac
  all=0; pid=0; echo "$flags" | grep -q a && all=1; echo "$flags" | grep -q o && pid=1
  printf '\nActive Connections\n\n  Proto  Local Address          Foreign Address        State'; [ $pid = 1 ] && printf '           PID'; echo
  sudo ss -H -4 -tunap 2>/dev/null | awk -v all=$all -v pid=$pid '{
    proto = toupper($1); state = $2; loc = $5; rem = $6; p = ""
    if (match($0, /pid=[0-9]+/)) p = substr($0, RSTART + 4, RLENGTH - 4)
    sub(/%[^:]*/, "", loc); sub(/^\*:/, "0.0.0.0:", loc); sub(/^\*:/, "0.0.0.0:", rem)
    if (state == "LISTEN" || state == "UNCONN") { if (!all) next; st = (proto == "TCP" ? "LISTENING" : ""); rem = (proto == "TCP" ? "0.0.0.0:0" : "*:*") }
    else if (state == "ESTAB") st = "ESTABLISHED"; else if (state == "TIME-WAIT") st = "TIME_WAIT"; else if (state == "SYN-SENT") st = "SYN_SENT"; else if (state == "CLOSE-WAIT") st = "CLOSE_WAIT"; else st = state
    printf "  %-6s %-22s %-22s %-15s %s\n", proto, loc, rem, st, (pid ? p : "")
  }' | sed 's/ *$//' | sort -k1,1 -k2,2V
}

do_route() {
  case "$(low "$1")" in
    print) printf '===========================================================================\nInterface List\n'
      for c in $(cards); do printf '%3d...%s ......%s\n' "$(cat /sys/class/net/$c/ifindex)" "$(mac_of $c | tr ':' ' ')" "$(label $c)"; done
      printf '  1...........................Software Loopback Interface 1\n===========================================================================\n\nIPv4 Route Table\n===========================================================================\nActive Routes:\nNetwork Destination        Netmask          Gateway       Interface  Metric\n'
      ip -4 route show | while read dest rest; do
        dev=$(echo "$rest" | sed -n 's/.*dev \([^ ]*\).*/\1/p'); via=$(echo "$rest" | sed -n 's/.*via \([^ ]*\).*/\1/p'); metric=$(echo "$rest" | sed -n 's/.*metric \([0-9]*\).*/\1/p')
        own=$(addrs "$dev" | head -1 | cut -d/ -f1)
        if [ "$dest" = default ]; then net=0.0.0.0; m=0.0.0.0; else net=$(echo $dest | cut -d/ -f1); p=$(echo $dest | grep / | cut -d/ -f2); m=$(mask "$([ -n "$p" ] && echo $p || echo 32)"); fi
        printf '%17s %16s %16s %15s %6s\n' "$net" "$m" "$([ -n "$via" ] && echo $via || echo On-link)" "$own" "$([ -n "$metric" ] && echo $metric || echo 25)"
      done
      printf '%17s %16s %16s %15s %6s\n' 127.0.0.0 255.0.0.0 On-link 127.0.0.1 331
      printf '===========================================================================\nPersistent Routes:\n  None\n' ;;
    add) # route add 10.2.0.0 mask 255.255.255.0 10.1.0.1
      [ "$(low "$3")" = mask ] && [ -n "$5" ] || { echo "Usage: route ADD destination MASK netmask gateway"; return 1; }
      if sudo ip route add "$2/$(prefix $4)" via "$5" 2>/dev/null; then echo " OK!"; else echo "The route addition failed: The parameter is incorrect."; return 1; fi ;;
    delete) [ -n "$2" ] || { echo "Usage: route DELETE destination"; return 1; }
      r=$(ip -4 route show | awk -v d="$2" '{ split($1, a, "/"); if (a[1] == d || ($1 == "default" && d == "0.0.0.0")) { print $1; exit } }')
      if [ -n "$r" ] && sudo ip route del "$r" 2>/dev/null; then echo " OK!"; else echo "The route deletion failed: Element not found."; return 1; fi ;;
    *) printf '\nManipulates network routing tables.\n\nROUTE PRINT\nROUTE ADD destination MASK netmask gateway\nROUTE DELETE destination\n\nExample:\n    route ADD 157.0.0.0 MASK 255.0.0.0 157.55.80.1\n'; return 1 ;;
  esac
}

do_nslookup() {
  name=$1; server=$2
  [ -n "$name" ] || { echo "Usage: nslookup NAME [SERVER]   (the interactive mode is not available in this lab)"; return 1; }
  [ -n "$server" ] || server=$(dns_servers | head -1)
  [ -n "$server" ] || { echo "*** Default servers are not available"; printf 'Server:  UnKnown\nAddress:  127.0.0.1\n\n*** UnKnown can%st find %s: No response from server\n' "'" "$name"; return 1; }
  sip=$(resolve "$server"); [ -n "$sip" ] || sip=$server
  printf 'Server:  %s\nAddress:  %s\n\n' "$([ "$sip" = "$server" ] && echo UnKnown || echo $server)" "$sip"
  if echo "$name" | grep -Eq '^[0-9]+(\.[0-9]+){3}$'; then
    out=$(dig +time=2 +tries=1 @"$sip" -x "$name" +short 2>/dev/null); rc=$?
    [ $rc = 0 ] && [ -n "$out" ] && ! echo "$out" | grep -q '^;;' && { printf 'Name:    %s\nAddress:  %s\n\n' "$(echo "$out" | head -1 | sed 's/\.$//')" "$name"; return 0; }
  else
    full=$(dig +time=2 +tries=1 +search @"$sip" "$name" A 2>/dev/null); rc=$?
    ans=$(echo "$full" | awk '/^;; ANSWER SECTION/ { on = 1; next } /^$/ { on = 0 } on && $4 == "A" { print $5 }')
    qname=$(echo "$full" | awk '/^;; QUESTION SECTION/ { getline; sub(/^;/, "", $1); sub(/\.$/, "", $1); print $1; exit }')
    if [ -n "$ans" ]; then
      echo "$full" | grep -q 'flags:[^;]* aa' || echo "Non-authoritative answer:"
      printf 'Name:    %s\n' "$([ -n "$qname" ] && echo $qname || echo $name)"
      if [ "$(echo "$ans" | wc -l)" = 1 ]; then printf 'Address:  %s\n\n' "$ans"; else printf 'Addresses:  %s\n' "$(echo "$ans" | head -1)"; echo "$ans" | tail -n +2 | sed 's/^/          /'; echo; fi
      return 0
    fi
    echo "$full" | grep -q 'status: NXDOMAIN' && { printf '*** %s can%st find %s: Non-existent domain\n' "$([ "$sip" = "$server" ] && echo UnKnown || echo $server)" "'" "$name"; return 1; }
    echo "$full" | grep -q 'status: NOERROR' && { printf 'Name:    %s\n\n' "$name"; return 0; }
    echo "$full" | grep -q 'status: REFUSED' && { printf '*** %s can%st find %s: Query refused\n' "$([ "$sip" = "$server" ] && echo UnKnown || echo $server)" "'" "$name"; return 1; }
  fi
  printf 'DNS request timed out.\n    timeout was 2 seconds.\n*** Request to %s timed-out\n' "$([ "$sip" = "$server" ] && echo UnKnown || echo $server)"; return 1
}

do_getmac() {
  printf '\nPhysical Address    Transport Name\n=================== ==========================================================\n'
  for c in $(cards); do printf '%-19s %s\n' "$(winmac $(mac_of $c))" "$(is_up $c && echo "\\Device\\Tcpip_{$(label $c)}" || echo 'Media disconnected')"; done
}

do_netsh() {
  # take "name=" and the like off each word; a quoted name with a space ("Ethernet 2") stays one word
  left=$#
  while [ $left -gt 0 ]; do word=$1; shift; set -- "$@" "$(printf '%s' "$word" | sed -E 's/^(name|source|addr|address|mask|gateway)=//I')"; left=$((left - 1)); done
  line=$(low "$*" | sed 's/  */ /g; s/^interface ipv4 /interface ip /; s/^int ip /interface ip /; s/ name=/ /; s/ source=/ /; s/ addr\(ess\)\?=/ /; s/ mask=/ /; s/ gateway=/ /; s/ static / static /')
  case "$line" in
    "interface ip show config"*|"interface ip show addresses"*|"interface ip show address"*)
      for c in $(cards); do
        printf '\nConfiguration for interface "%s"\n' "$(label $c)"
        printf '    DHCP enabled:                         %s\n' "$(has_dhcp $c && echo Yes || echo No)"
        for a in $(addrs $c); do p=$(echo $a | cut -d/ -f2); printf '    IP Address:                           %s\n    Subnet Prefix:                        %s (mask %s)\n' "$(echo $a | cut -d/ -f1)" "$(ip -4 route show dev $c scope link | awk '{ print $1; exit }')" "$(mask $p)"; done
        g=$(gateway_of $c); [ -n "$g" ] && printf '    Default Gateway:                      %s\n    Gateway Metric:                       0\n' "$g"
        printf '    InterfaceMetric:                      25\n'
        first=1; for d in $(dns_servers); do if [ $first = 1 ]; then printf '    Statically Configured DNS Servers:    %s\n' "$d"; first=0; else printf '                                          %s\n' "$d"; fi; done
        [ $first = 1 ] && printf '    Statically Configured DNS Servers:    None\n'
      done; echo ;;
    "interface ip show dns"*) for c in $(cards); do printf '\nConfiguration for interface "%s"\n' "$(label $c)"; first=1; for d in $(dns_servers); do if [ $first = 1 ]; then printf '    Statically Configured DNS Servers:    %s\n' "$d"; first=0; else printf '                                          %s\n' "$d"; fi; done; [ $first = 1 ] && printf '    Statically Configured DNS Servers:    None\n'; done; echo ;;
    "interface show interface"*) printf '\nAdmin State    State          Type             Interface Name\n-------------------------------------------------------------------------\n'
      for c in $(cards); do printf '%-14s %-14s %-16s %s\n' Enabled "$(is_up $c && echo Connected || echo Disconnected)" Dedicated "$(label $c)"; done; echo ;;
    "interface ip set address "*)
      # netsh interface ip set address "Ethernet" static ADDRESS MASK [GATEWAY]   |   ... "Ethernet" dhcp
      shift 4; c=$(card_of "$1") || { echo "The filename, directory name, or volume label syntax is incorrect."; echo "(No interface is called \"$1\". See: netsh interface show interface)"; return 1; }
      mode=$(low "$2")
      if [ "$mode" = dhcp ]; then sudo ip -4 addr flush dev $c; sudo pkill -f "udhcpc.*$c"; sudo udhcpc -i $c -n -q -t 4 -T 2 >/dev/null 2>&1; sudo touch /run/wincmd-dhcp-$c; echo; return 0; fi
      [ "$mode" = static ] && [ -n "$4" ] || { printf 'Usage: netsh interface ip set address "NAME" static ADDRESS MASK [GATEWAY]\n       netsh interface ip set address "NAME" dhcp\n'; return 1; }
      p=$(prefix "$4"); echo "$3" | grep -Eq '^[0-9]+(\.[0-9]+){3}$' && [ "$p" -ge 1 ] 2>/dev/null || { echo "Invalid address parameter ($3 $4)."; return 1; }
      sudo pkill -f "udhcpc.*$c"; sudo rm -f /run/wincmd-dhcp-$c; sudo ip -4 addr flush dev $c; sudo ip addr add "$3/$p" dev $c || return 1; sudo ip link set $c up
      [ -n "$5" ] && { sudo ip route replace default via "$5" dev $c || { echo "The default gateway is not on the same network segment (subnet) that is defined by the IP address and subnet mask."; return 1; }; }
      echo ;;
    "interface ip set dns "*|"interface ip set dnsservers "*)
      shift 4; card_of "$1" >/dev/null || { echo "(No interface is called \"$1\". See: netsh interface show interface)"; return 1; }
      [ "$(low "$2")" = static ] && [ -n "$3" ] || { printf 'Usage: netsh interface ip set dns "NAME" static ADDRESS\n'; return 1; }
      { grep -v '^nameserver' /etc/resolv.conf 2>/dev/null; echo "nameserver $3"; } | sudo tee /etc/resolv.conf.new >/dev/null && sudo mv /etc/resolv.conf.new /etc/resolv.conf; echo ;;
    *) printf 'The following commands are available in this lab:\n\n  netsh interface show interface\n  netsh interface ip show config\n  netsh interface ip show dns\n  netsh interface ip set address "NAME" static ADDRESS MASK [GATEWAY]\n  netsh interface ip set address "NAME" dhcp\n  netsh interface ip set dns "NAME" static ADDRESS\n'; return 1 ;;
  esac
}

case "$cmd" in
  ipconfig) do_ipconfig "$@" ;; ping) do_ping "$@" ;; tracert) do_tracert "$@" ;; arp) do_arp "$@" ;;
  netstat) do_netstat "$@" ;; route) do_route "$@" ;; nslookup) do_nslookup "$@" ;; getmac) do_getmac "$@" ;;
  netsh) do_netsh "$@" ;; cls) clear ;;
  *) echo "wincmd: unknown command $cmd"; exit 1 ;;
esac
`;

export const installWindowsTools = String.raw`mkdir -p /opt/windows/bin
cat > /opt/windows/wincmd <<'WINCMD_END'
` + script + String.raw`WINCMD_END
chmod 755 /opt/windows/wincmd
for c in ipconfig ping tracert arp netstat route nslookup getmac netsh cls; do ln -sf ../wincmd /opt/windows/bin/$c; done
cat > /etc/profile.d/windows-tools.sh <<'WINCMD_END'
# Windows-style commands for the student (see /opt/windows/wincmd). Names work in any case.
if [ "$(id -un)" = student ]; then
  PATH=/opt/windows/bin:$PATH
  command_not_found_handle() {
    local low; low=$(echo "$1" | tr 'A-Z' 'a-z' | sed 's/\.exe$//')
    if [ -x "/opt/windows/bin/$low" ]; then shift; "/opt/windows/bin/$low" "$@"; return; fi
    echo "'$1' is not recognized as an internal or external command, operable program or batch file." >&2; return 127
  }
fi
WINCMD_END
`;

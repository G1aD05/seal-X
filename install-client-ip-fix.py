#!/usr/bin/env python3
"""Fixes the IP seen behind Render's proxy: adds CLIENT_IP_HEADER, a Tier 4 'Check detected IP' button
and the README note. Needs the IP-ban and signup-IP changes to be installed already.

Run from the repo root (the folder that contains server/):   python3 install-client-ip-fix.py
It finds each edit by its surrounding text (not line numbers) and is all-or-nothing: if
anything doesn't match it says what and changes NOTHING. Backups are saved next to each
changed file as *.bak-before-clientipfix.
"""
import base64, os, shutil, subprocess, sys, tempfile

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
SERVER = os.path.join(ROOT, 'server')
FILES = ['server.js', 'public/js/api.js', 'public/js/main.js', 'README.md']
DIST = ['public/js/api.js', 'public/js/main.js']   # also copied to worker/dist/js/ if it exists
CODE = "ZGVmIGVkaXQocCwgcGFpcnMpOgogICAgcz1vcGVuKHApLnJlYWQoKQogICAgZm9yIG9sZCxuZXcgaW4gcGFpcnM6CiAgICAgICAgYXNzZXJ0IHMuY291bnQob2xkKT09MSwocCxvbGRbOjcwXSxzLmNvdW50KG9sZCkpCiAgICAgICAgcz1zLnJlcGxhY2Uob2xkLG5ldykKICAgIG9wZW4ocCwndycpLndyaXRlKHMpCgplZGl0KCdzZXJ2ZXIuanMnLFsKKCJhcHAuc2V0KCd0cnVzdCBwcm94eScsIFRSVVNUX1BST1hZX0hPUFMpOyAvLyBuZWVkZWQgZm9yIHNlY3VyZSBjb29raWVzIChhbmQgcmVxLmlwKSBiZWhpbmQgUmVuZGVyJ3MgcHJveHlcbiIsCiIiImFwcC5zZXQoJ3RydXN0IHByb3h5JywgVFJVU1RfUFJPWFlfSE9QUyk7IC8vIG5lZWRlZCBmb3Igc2VjdXJlIGNvb2tpZXMgKGFuZCByZXEuaXApIGJlaGluZCBSZW5kZXIncyBwcm94eQovLyBJZiByZXEuaXAgdHVybnMgb3V0IHRvIGJlIGEgcHJveHkncyBhZGRyZXNzIGFueXdheSAoUmVuZGVyJ3MgaW50ZXJuYWwgMTAueCBob3AsIHNheSksIG5hbWUgYSBoZWFkZXIgdGhhdAovLyBjYXJyaWVzIHRoZSByZWFsIHZpc2l0b3IgSVAsIGUuZy4gQ0xJRU5UX0lQX0hFQURFUj1jZi1jb25uZWN0aW5nLWlwLiBPbmx5IHNldCBpdCB3aGVuIGV2ZXJ5IHJlcXVlc3QgcmVhbGx5Ci8vIHBhc3NlcyB0aHJvdWdoIHRoZSBwcm94eSB0aGF0IHdyaXRlcyB0aGF0IGhlYWRlciAob24gUmVuZGVyIGl0J3MgQ2xvdWRmbGFyZSksIHNpbmNlIGFueW9uZSBjb3VsZCBmb3JnZSBpdAovLyBieSB0YWxraW5nIHRvIHRoZSBzZXJ2ZXIgc29tZSBvdGhlciB3YXkuIFdoZW4gdGhlIGhlYWRlciBpcyBtaXNzaW5nIG9yIGlzbid0IGFuIElQIHdlIGZhbGwgYmFjayB0byByZXEuaXAuCmNvbnN0IENMSUVOVF9JUF9IRUFERVIgPSBTdHJpbmcocHJvY2Vzcy5lbnYuQ0xJRU5UX0lQX0hFQURFUiB8fCAnJykudHJpbSgpLnRvTG93ZXJDYXNlKCk7CmFwcC51c2UoKHJlcSwgcmVzLCBuZXh0KSA9PiB7CiAgaWYgKENMSUVOVF9JUF9IRUFERVIpIHsKICAgIGNvbnN0IHJhdyA9IFN0cmluZyhyZXEuaGVhZGVyc1tDTElFTlRfSVBfSEVBREVSXSB8fCAnJykuc3BsaXQoJywnKVswXS50cmltKCk7CiAgICBpZiAobm9ybWFsaXplSXAocmF3KSkgT2JqZWN0LmRlZmluZVByb3BlcnR5KHJlcSwgJ2lwJywgeyB2YWx1ZTogcmF3LCBjb25maWd1cmFibGU6IHRydWUsIGVudW1lcmFibGU6IHRydWUsIHdyaXRhYmxlOiB0cnVlIH0pOwogIH0KICBuZXh0KCk7Cn0pOwoiIiIpLAooImZ1bmN0aW9uIHJhd1JlcXVlc3RJcChyZXEpIHtcbiIsCiAiZnVuY3Rpb24gcmF3UmVxdWVzdElwKHJlcSkge1xuICBpZiAoQ0xJRU5UX0lQX0hFQURFUikge1xuICAgIGNvbnN0IHZpYUhlYWRlciA9IG5vcm1hbGl6ZUlwKFN0cmluZygocmVxLmhlYWRlcnMgJiYgcmVxLmhlYWRlcnNbQ0xJRU5UX0lQX0hFQURFUl0pIHx8ICcnKS5zcGxpdCgnLCcpWzBdLnRyaW0oKSk7XG4gICAgaWYgKHZpYUhlYWRlcikgcmV0dXJuIHZpYUhlYWRlcjtcbiAgfVxuIiksCigiLy8gVGllciA0OiB0aGUgYWRkcmVzcyBhbiBhY2NvdW50IHdhcyBjcmVhdGVkIGZyb20iLAoiIiIvLyBUaWVyIDQ6IHdoYXQgdGhlIHNlcnZlciBzZWVzIGZvciBZT1VSIHJlcXVlc3QsIHNvIHlvdSBjYW4gdGVsbCB3aGljaCBoZWFkZXIgY2FycmllcyB0aGUgcmVhbCBJUC4KYXBwLmdldCgnL2FwaS9hZG1pbi9pcC1kZWJ1ZycsIHJlcXVpcmVUaWVyNCwgKHJlcSwgcmVzKSA9PiB7CiAgY29uc3QgaCA9IHJlcS5oZWFkZXJzIHx8IHt9OwogIGNvbnN0IHNlZW4gPSByZXF1ZXN0SXAocmVxKTsKICByZXMuanNvbih7CiAgICBkZXRlY3RlZElwOiByZXEuaXAgfHwgbnVsbCwKICAgIGRldGVjdGVkSXNQcml2YXRlOiAhIShzZWVuICYmIHNlZW4ucHJpdmF0ZSksCiAgICBzb2NrZXRBZGRyZXNzOiAocmVxLnNvY2tldCAmJiByZXEuc29ja2V0LnJlbW90ZUFkZHJlc3MpIHx8IG51bGwsCiAgICB4Rm9yd2FyZGVkRm9yOiBoWyd4LWZvcndhcmRlZC1mb3InXSB8fCBudWxsLAogICAgY2ZDb25uZWN0aW5nSXA6IGhbJ2NmLWNvbm5lY3RpbmctaXAnXSB8fCBudWxsLAogICAgdHJ1ZUNsaWVudElwOiBoWyd0cnVlLWNsaWVudC1pcCddIHx8IG51bGwsCiAgICB4UmVhbElwOiBoWyd4LXJlYWwtaXAnXSB8fCBudWxsLAogICAgdHJ1c3RQcm94eUhvcHM6IFRSVVNUX1BST1hZX0hPUFMsCiAgICBjbGllbnRJcEhlYWRlcjogQ0xJRU5UX0lQX0hFQURFUiB8fCBudWxsCiAgfSk7Cn0pOwoKLy8gVGllciA0OiB0aGUgYWRkcmVzcyBhbiBhY2NvdW50IHdhcyBjcmVhdGVkIGZyb20iIiIpLApdKQplZGl0KCdwdWJsaWMvanMvYXBpLmpzJyxbCigiICBnZXRJcEJhbnMoKSB7IiwiICBnZXRJcERlYnVnKCkgeyByZXR1cm4gdGhpcy5fcmVxKCcvYXBpL2FkbWluL2lwLWRlYnVnJyk7IH0sXG4gIGdldElwQmFucygpIHsiKSwKXSkKZWRpdCgncHVibGljL2pzL21haW4uanMnLFsKKCIiIiAgICAnPGRpdiBpZD0iaXAtYmFucy1saXN0IiBjbGFzcz0iZ3JhbnRlZC11c2VyLWxpc3QiPjwvZGl2PicgKwoiIiIsCiAiIiIgICAgJzxkaXYgY2xhc3M9ImJhbm5lci1yb3ciIHN0eWxlPSJtYXJnaW4tYm90dG9tOjEwcHg7Ij48YnV0dG9uIGNsYXNzPSJjaGlwLWJ0biIgaWQ9ImlwLWRlYnVnLWJ0biIgdHlwZT0iYnV0dG9uIj5DaGVjayBkZXRlY3RlZCBJUDwvYnV0dG9uPjwvZGl2PicgKwogICAgJzxkaXYgaWQ9ImlwLWJhbnMtbGlzdCIgY2xhc3M9ImdyYW50ZWQtdXNlci1saXN0Ij48L2Rpdj4nICsKIiIiKSwKKCIgICQoJ2lwLWJhbi1hZGQtYnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCBhZGRNYW51YWxJcEJhbik7XG4iLAogIiAgJCgnaXAtYmFuLWFkZC1idG4nKS5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIGFkZE1hbnVhbElwQmFuKTtcbiAgJCgnaXAtZGVidWctYnRuJykuYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCBhc3luYyAoKSA9PiB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IGQgPSBhd2FpdCBBUEkuZ2V0SXBEZWJ1ZygpO1xuICAgICAgYWxlcnQoJ1doYXQgdGhlIHNlcnZlciBzZWVzIGZvciB5b3VyIHJlcXVlc3Q6XFxuXFxuJyArIE9iamVjdC5lbnRyaWVzKGQpLm1hcCgoW2ssIHZdKSA9PiBrICsgJzogJyArICh2ID09PSBudWxsID8gJyhub25lKScgOiB2KSkuam9pbignXFxuJykpO1xuICAgIH0gY2F0Y2ggKGV4KSB7IGFsZXJ0KGV4Lm1lc3NhZ2UpOyB9XG4gIH0pO1xuIiksCl0pCnM9b3BlbignUkVBRE1FLm1kJykucmVhZCgpCmlmICdDTElFTlRfSVBfSEVBREVSJyBub3QgaW4gczoKICAgIG9wZW4oJ1JFQURNRS5tZCcsJ3cnKS53cml0ZShzLnJzdHJpcCgnXG4nKSArICJcbi0gSWYgdGhlIHNlcnZlciBsb2dzIGEgcHJpdmF0ZSBhZGRyZXNzIGxpa2UgYDEwLnhgIGZvciB2aXNpdG9ycywgaXQgaXMgc2VlaW5nIFJlbmRlcidzIGludGVybmFsIHByb3h5LiBVc2UgKipDaGVjayBkZXRlY3RlZCBJUCoqIGluIHRoZSBJUCBCYW5zIHNlY3Rpb24gdG8gc2VlIHRoZSBoZWFkZXJzIGl0IHJlY2VpdmVzLCB0aGVuIGVpdGhlciByYWlzZSBgVFJVU1RfUFJPWFlfSE9QU2Agb3Igc2V0ICoqYENMSUVOVF9JUF9IRUFERVJgKiogKGUuZy4gYGNmLWNvbm5lY3RpbmctaXBgKSB0byB0aGUgaGVhZGVyIHRoYXQgaG9sZHMgdGhlIHJlYWwgdmlzaXRvciBJUC4gRG9uJ3QgcmVseSBvbiBJUCBiYW5zIHVudGlsIHRoZSBkZXRlY3RlZCBJUCBpcyB5b3Vycy5cbiIpCg=="

def die(msg):
    print('\nNOTHING WAS CHANGED.\n' + msg); sys.exit(1)

sj = os.path.join(SERVER, 'server.js')
if not os.path.isfile(sj):
    die("Can't find server/server.js here. Run this from the repo root (or pass the repo path as an argument).")
text = open(sj).read()
if 'ipBanFor' not in text:
    die("This copy doesn't have the IP-ban code yet. Get the 'added ip bans' commit first (git pull), then run this.")
if 'createdFrom' not in text:
    die("Install the signup-IP change first (install-signup-ip.py), then run this.")
if 'CLIENT_IP_HEADER' in text:
    print('This fix is already installed. Nothing to do.'); sys.exit(0)

tmp = tempfile.mkdtemp()
for f in FILES:
    src = os.path.join(SERVER, f)
    if not os.path.isfile(src): die('Missing file: ' + src)
    dst = os.path.join(tmp, f); os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(src, dst)

cwd = os.getcwd(); os.chdir(tmp)
try:
    exec(compile(base64.b64decode(CODE).decode(), 'client-ip-fix', 'exec'), {'__name__': '__signup__'})
except AssertionError as e:
    a = e.args[0] if e.args else ('?', '?')
    os.chdir(cwd)
    die("Couldn't find (or found more than once) this text in %s:\n    %s\n"
        "Your copy differs from GitHub around there. Send me that file and I'll adapt this." % (a[0], a[1] if len(a) > 1 else ''))
except Exception as e:
    os.chdir(cwd); die('Failed: %r' % (e,))
finally:
    os.chdir(cwd)

if shutil.which('node'):
    for f in ['server.js', 'public/js/api.js', 'public/js/main.js']:
        r = subprocess.run(['node', '--check', os.path.join(tmp, f)], capture_output=True, text=True)
        if r.returncode: die('Syntax check failed on %s:\n%s' % (f, r.stderr))

for f in FILES:
    live = os.path.join(SERVER, f)
    shutil.copy2(live, live + '.bak-before-clientipfix')
    shutil.copy2(os.path.join(tmp, f), live)
    print('updated  server/' + f)
for f in DIST:
    d = os.path.join(SERVER, 'worker', 'dist', 'js', os.path.basename(f))
    if os.path.isdir(os.path.dirname(d)):
        shutil.copy2(os.path.join(tmp, f), d); print('updated  server/worker/dist/js/' + os.path.basename(f))
shutil.rmtree(tmp, ignore_errors=True)
print('\nDone. Restart the server.')

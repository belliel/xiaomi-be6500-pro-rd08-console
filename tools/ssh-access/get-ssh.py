import argparse
import ipaddress
import sys
import subprocess

def is_valid_ip(address: str) -> bool:
  try:
    ipaddress.ip_address(address)
    return True
  except ValueError:
    return False

reboot_note = (
    "router/persist.sh concerns SSH startup on the router after a reboot. "
    "A successful login confirms access for the current boot only."
)
parser = argparse.ArgumentParser(
    description="Get root for router Xiaomi BE6500 PRO RD08",
    epilog=reboot_note,
)
parser.add_argument("--ip", help="Ip address of router [xxx.xxx.xxx.xxx]", required=True)
parser.add_argument("--web-panel-password", help="Panel password", required=True)
parser.add_argument("--root-password", help="Root password you want to set", required=True)

args = parser.parse_args()
bad_input = False

if not is_valid_ip(args.ip):
    print("ip address is not valid")
    bad_input = True
if len(args.web_panel_password) < 8:
    print("web panel password length is lower than 8 symbols")
    bad_input = True
if len(args.root_password) < 8:
    print("root password is lower than 8 symbols")
    bad_input = True

if bad_input:
    sys.exit(1)

result = subprocess.run([
    "pip",
    "install",
    "-r",
    "requirements.txt",
], check=False, cwd="miwifi", capture_output=True, text=True)

if result.returncode != 0:
    print(result.stdout)
    print("failed to install requirements for miwifi, please fix pip")
    sys.exit(1)

print("Requirements was installed")


result = subprocess.run([
    "python3",
    "unlock.py",
    "--check",
    "--ip",
    args.ip,
    "--web-password",
    args.web_panel_password
], check=False, cwd="miwifi", capture_output=True, text=True)

if result.returncode != 0:
    print(result.stdout)
    print("non success code")
    sys.exit(1)

print("good")

result = subprocess.run([
    "python3",
    "unlock.py",
    "--ip",
    args.ip,
    "--web-password",
    args.web_panel_password,
    "--root-password",
    args.root_password
], check=False, cwd="miwifi", capture_output=True, text=True)

if result.returncode != 0:
    print(result.stdout)
    print("non success code")
    sys.exit(1)

print("good")

print(result.stdout)

if "router/persist.sh" in result.stdout:
    print(reboot_note)

if "RESULT: SUCCESS (already unlocked)" in result.stdout:
    print("it's already unlocked")
else:
    print("good")

result = subprocess.run([
    "python3",
    "router.py",
    "--ip",
    args.ip,
    "--password",
    args.root_password,
    "--check"
], check=False, cwd="miwifi", capture_output=True, text=True)

print(result.stdout)

result = subprocess.run([
    "python3",
    "router.py",
    "--ip",
    args.ip,
    "--password",
    args.root_password,
    "--script",
    "router/persist.sh"
], check=False, cwd="miwifi", capture_output=True, text=True)

print(result.stdout)


result = subprocess.run([
    "python3",
    "router.py",
    "--ip",
    args.ip,
    "--password",
    args.root_password,
    "--script",
    "router/out_off.sh"
], check=False, cwd="miwifi", capture_output=True, text=True)

print(result.stdout)

# SSH access utility

Leave `tools/ssh-access/get-ssh.py` to the operator. Do not open the file, search its contents, or include it in diffs you inspect.

The operator supplies the router's LAN IP address, the current web admin password, and the new password for the SSH `root` account.

Example
```bash
cd tools/ssh-access
python3 get-ssh.py --ip "192.168.31.1" --web-panel-password "PASSWORD" --root-password "ROOT PASSWORD"
```

For an existing SSH connection, use the [SSH check in the README](README.md#checking-ssh-after-a-reboot).

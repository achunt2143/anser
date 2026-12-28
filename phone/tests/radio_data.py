#!/usr/bin/env python3
"""Asks the radio for a data connection by hand, past ofono, and says how it
answers. On the phone, as root: adb push it to /tmp, then
python3 /tmp/radio_data.py [access point]

It works without a card, too: then the modem has to refuse. 4100 (or "no
dsi handle") means the request never left the phone: look at netmgrd, its
socket in /dev/socket/netmgr, and dummy_netd. With a card and a network it does
connect, so it uses the card's data for a moment."""
import ctypes as C, re, struct, subprocess, sys, time

g = C.CDLL('libgbinder.so.1'); V = C.c_void_p
for name, result, args in (
        ('gbinder_servicemanager_new', V, [C.c_char_p]), ('gbinder_servicemanager_get_service_sync', V, [V, C.c_char_p, C.POINTER(C.c_int)]),
        ('gbinder_client_new', V, [V, C.c_char_p]), ('gbinder_client_new_request', V, [V]), ('gbinder_local_request_init_writer', None, [V, V]),
        ('gbinder_writer_append_int32', None, [V, C.c_uint32]), ('gbinder_writer_append_bool', None, [V, C.c_int]),
        ('gbinder_writer_append_buffer_object', C.c_uint, [V, V, C.c_size_t]), ('gbinder_writer_append_buffer_object_with_parent', C.c_uint, [V, V, C.c_size_t, V]),
        ('gbinder_writer_append_hidl_string_vec', None, [V, V, C.c_ssize_t]), ('gbinder_client_transact_sync_oneway', C.c_int, [V, C.c_uint32, V])):
    f = getattr(g, name); f.restype = result; f.argtypes = args


class Parent(C.Structure): _fields_ = [('index', C.c_uint32), ('offset', C.c_uint32)]


def ask(point, network=3, protocol=3, types=17, face=b'android.hardware.radio@1.4::IRadio', setup_data_call_1_4=146):
    """setupDataCall_1_4(serial, network: 3 is LTE, profile, roaming, reason, addresses, dnses)"""
    radio = g.gbinder_servicemanager_get_service_sync(g.gbinder_servicemanager_new(b'/dev/hwbinder'), face + b'/slot1', C.byref(C.c_int()))
    if not radio: sys.exit('the radio is not there')
    client = g.gbinder_client_new(radio, face); request = g.gbinder_client_new_request(client); w = (V * 4)(); g.gbinder_local_request_init_writer(request, w)
    texts = [C.create_string_buffer(t) for t in (point, b'', b'')]  # access point, user, password
    text = lambda b: struct.pack('<QIB3x', C.addressof(b), len(b) - 1, 0)
    profile = C.create_string_buffer(struct.pack('<i4x', 0) + text(texts[0]) + struct.pack('<iii4x', protocol, protocol, 0) + text(texts[1]) + text(texts[2])
                                     + struct.pack('<iiiiB3xiiiBB6x', 0, 0, 0, 0, 1, types, 0, 0, 0, 0), 112)
    g.gbinder_writer_append_int32(w, 0x7a000100); g.gbinder_writer_append_int32(w, network)
    index = g.gbinder_writer_append_buffer_object(w, profile, 112); parents = [Parent(index, at) for at in (8, 40, 56)]
    for b, p in zip(texts, parents): g.gbinder_writer_append_buffer_object_with_parent(w, b, len(b), C.byref(p))
    g.gbinder_writer_append_bool(w, 1); g.gbinder_writer_append_int32(w, 1); none = (C.c_char_p * 1)(None)
    for _ in range(2): g.gbinder_writer_append_hidl_string_vec(w, none, 0)
    return g.gbinder_client_transact_sync_oneway(client, setup_data_call_1_4, request)


def prop(name, *value): return subprocess.run(['setprop', name, *value] if value else ['getprop', name], capture_output=True, text=True).stdout.strip()
def log(*a): return subprocess.run(['/android/system/bin/logcat', *a], capture_output=True, text=True, errors='replace').stdout


LOG = 'persist.vendor.radio.adb_log_on'; before = prop(LOG) or '0'
try:
    prop(LOG, '1'); prop('ctl.restart', 'vendor.qcrild'); time.sleep(13); log('-c')
    if ask((sys.argv[1] if len(sys.argv) > 1 else 'test').encode()): sys.exit('the request was not taken')
    time.sleep(6); said = log('-d', '-b', 'all')
finally: prop(LOG, before); prop('ctl.restart', 'vendor.qcrild')
states = re.findall(r'setCurrentState = (\w+State)', said); cause = re.findall(r'operator\(\): cause = (\d+)', said)
if 'Unable to get dsi handle' in said: print('The request never left the phone (no dsi handle). Is dummy_netd running?')
elif 'ConnectingState' in states: print('The request went to the modem.')
print('steps:', ' > '.join(states) or 'none', '| cause:', ', '.join(cause) or 'none yet')

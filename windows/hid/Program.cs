// pdhid: makes this PC a Bluetooth LE mouse (HID over GATT). Commands on stdin, events on stdout.
using Windows.Devices.Bluetooth.GenericAttributeProfile;
using Windows.Storage.Streams;
using Windows.Devices.Bluetooth;
using Windows.Devices.Enumeration;

static IBuffer B(params byte[] b) { var w = new DataWriter(); w.WriteBytes(b); return w.DetachBuffer(); }
static Guid U(ushort s) => Guid.Parse($"0000{s:x4}-0000-1000-8000-00805f9b34fb");

var sp = (await GattServiceProvider.CreateAsync(U(0x1812))).ServiceProvider;
byte[] map = { 0x05,0x01,0x09,0x02,0xA1,0x01,0x09,0x01,0xA1,0x00,0x05,0x09,0x19,0x01,0x29,0x03,0x15,0x00,0x25,0x01,0x95,0x03,0x75,0x01,0x81,0x02,0x95,0x01,0x75,0x05,0x81,0x03,0x05,0x01,0x09,0x30,0x09,0x31,0x09,0x38,0x15,0x81,0x25,0x7F,0x75,0x08,0x95,0x03,0x81,0x06,0xC0,0xC0 };

async Task<GattLocalCharacteristic> Ch(ushort id, GattCharacteristicProperties p, GattProtectionLevel rd, GattProtectionLevel wr, byte[] val) {
  var prm = new GattLocalCharacteristicParameters { CharacteristicProperties = p, ReadProtectionLevel = rd, WriteProtectionLevel = wr };
  if (val != null) prm.StaticValue = B(val);
  var r = await sp.Service.CreateCharacteristicAsync(U(id), prm);
  Console.WriteLine($"{id:x4} -> {r.Error}");
  return r.Characteristic;
}
var enc = GattProtectionLevel.EncryptionRequired; var plain = GattProtectionLevel.Plain;
await Ch(0x2a4a, GattCharacteristicProperties.Read, enc, plain, new byte[] { 0x11, 0x01, 0x00, 0x02 });
await Ch(0x2a4b, GattCharacteristicProperties.Read, enc, plain, map);
await Ch(0x2a4c, GattCharacteristicProperties.WriteWithoutResponse, plain, enc, null);
await Ch(0x2a4e, GattCharacteristicProperties.Read | GattCharacteristicProperties.WriteWithoutResponse, enc, enc, null);
var rep = await Ch(0x2a4d, GattCharacteristicProperties.Read | GattCharacteristicProperties.Notify, enc, plain, null);
var d = await rep.CreateDescriptorAsync(U(0x2908), new GattLocalDescriptorParameters { ReadProtectionLevel = enc, StaticValue = B(0, 1) });
Console.WriteLine($"2908 -> {d.Error}");
sp.AdvertisementStatusChanged += (s, e) => Console.WriteLine($"adv {e.Status} {e.Error}");
rep.SubscribedClientsChanged += (s, e) => Console.WriteLine($"subscribed {rep.SubscribedClients.Count}");
sp.StartAdvertising(new GattServiceProviderAdvertisingParameters { IsDiscoverable = true, IsConnectable = true });
Console.WriteLine("ready");

// stdin protocol: "m dx dy" (relative move, any size), "b mask" (1=left 2=right 4=middle, held until changed), "w n" (wheel), "q".
byte btn = 0;
static sbyte C(int v) => (sbyte)Math.Clamp(v, -127, 127);
async Task Send(int dx, int dy, int wh) { if (rep.SubscribedClients.Count > 0) { await rep.NotifyValueAsync(B(btn, (byte)C(dx), (byte)C(dy), (byte)C(wh))); await Task.Delay(8); } } // 8 ms = BLE's usual minimum interval; faster just queues
string line;
while ((line = Console.ReadLine()) != null) {
  var p = line.Split(' ', StringSplitOptions.RemoveEmptyEntries); if (p.Length == 0) continue;
  try {
    if (p[0] == "m") { int dx = int.Parse(p[1]), dy = int.Parse(p[2]); while (dx != 0 || dy != 0) { int x = Math.Clamp(dx, -127, 127), y = Math.Clamp(dy, -127, 127); await Send(x, y, 0); dx -= x; dy -= y; } }
    else if (p[0] == "b") { btn = byte.Parse(p[1]); await Send(0, 0, 0); }
    else if (p[0] == "w") await Send(0, 0, int.Parse(p[1]));
    else if (p[0] == "unpair") { // forget paired devices whose name contains p[1] (stale bonds make the phone drop the pairing)
      foreach (var sel in new[] { BluetoothLEDevice.GetDeviceSelectorFromPairingState(true), BluetoothDevice.GetDeviceSelectorFromPairingState(true) })
        foreach (var di in await DeviceInformation.FindAllAsync(sel)) if (di.Name.Contains(p[1], StringComparison.OrdinalIgnoreCase)) { var r = await di.Pairing.UnpairAsync(); Console.WriteLine($"unpair {di.Name} {r.Status}"); }
      Console.WriteLine("unpair done");
    }
    else if (p[0] == "q") break;
  } catch (Exception e) { Console.WriteLine("err " + e.Message); }
}
sp.StopAdvertising();

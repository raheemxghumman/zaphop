// Creates a Wi-Fi network from this laptop until the program ends.
// Usage: zaphop-wifi.exe <name> <password>. Prints "started" or "failed <why>".
using System;
using System.Collections.Generic;
using System.Threading;
using Windows.Devices.WiFiDirect;
using Windows.Security.Credentials;

static class Program {
  static readonly List<WiFiDirectDevice> joined = new List<WiFiDirectDevice>();
  static int Main(string[] a) {
    if (a.Length < 2) { Console.WriteLine("failed usage"); return 2; }
    try {
      var listener = new WiFiDirectConnectionListener();
      listener.ConnectionRequested += (s, e) => {
        // Phones that joined with the password still need a formal yes.
        var request = e.GetConnectionRequest();
        var op = WiFiDirectDevice.FromIdAsync(request.DeviceInformation.Id);
        op.Completed = (o, status) => { if (status == Windows.Foundation.AsyncStatus.Completed) lock (joined) joined.Add(o.GetResults()); };
      };
      var publisher = new WiFiDirectAdvertisementPublisher();
      publisher.Advertisement.IsAutonomousGroupOwnerEnabled = true;
      publisher.Advertisement.LegacySettings.IsEnabled = true;
      publisher.Advertisement.LegacySettings.Ssid = a[0];
      publisher.Advertisement.LegacySettings.Passphrase = new PasswordCredential("zaphop", "zaphop", a[1]);
      publisher.StatusChanged += (s, e) => {
        if (e.Status == WiFiDirectAdvertisementPublisherStatus.Started) Console.WriteLine("started");
        if (e.Status == WiFiDirectAdvertisementPublisherStatus.Aborted) Console.WriteLine("failed " + e.Error);
      };
      publisher.Start();
      // The parent holds our input open. When it goes away, so do we.
      while (Console.In.Read() != -1) { }
      publisher.Stop();
      return 0;
    } catch (Exception e) { Console.WriteLine("failed " + e.Message); return 1; }
  }
}

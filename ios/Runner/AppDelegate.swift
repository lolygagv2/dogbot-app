import Flutter
import UIKit
import AVFoundation

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    // Configure audio session for background playback + PTT recording
    let audioSession = AVAudioSession.sharedInstance()
    try? audioSession.setCategory(.playAndRecord, options: [.defaultToSpeaker, .allowBluetooth])
    try? audioSession.setActive(true)

    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  // UIScene lifecycle (mandatory when built with the iOS 27 SDK / Xcode 27).
  // Plugins register here, once the implicit Flutter engine exists, and NOT in
  // didFinishLaunchingWithOptions. Any future method channels or platform views
  // belong here too, via engineBridge.applicationRegistrar.messenger().
  // Do not touch window?.rootViewController at launch: it is nil under UIScene.
  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
  }
}

package dev.deckbridge.nativebridge

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.view.KeyEvent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.nio.charset.StandardCharsets

class DeckBridgeNativeModule : Module() {
  private var nsdManager: NsdManager? = null
  private var discoveryListener: NsdManager.DiscoveryListener? = null
  private var multicastLock: WifiManager.MulticastLock? = null
  @Volatile
  private var volumePagingEnabled: Boolean = false

  override fun definition() = ModuleDefinition {
    Name("DeckBridgeNative")

    Events("onServiceDiscovered", "onThermalStatusChanged", "onVolumePageKey")

    AsyncFunction("getBatteryHealthAsync") {
      readBatteryHealth()
    }

    AsyncFunction("startNsdDiscovery") { serviceType: String ->
      startNsd(serviceType)
    }

    AsyncFunction("stopNsdDiscovery") {
      stopNsd()
    }

    AsyncFunction("setVolumeKeyPagingEnabled") { enabled: Boolean ->
      volumePagingEnabled = enabled
    }

    OnDestroy {
      stopNsd()
    }
  }

  fun onHostActivityKeyDown(keyCode: Int): Boolean {
    if (!volumePagingEnabled) return false
    return when (keyCode) {
      KeyEvent.KEYCODE_VOLUME_UP -> {
        sendEvent("onVolumePageKey", mapOf("direction" to "prev"))
        true
      }
      KeyEvent.KEYCODE_VOLUME_DOWN -> {
        sendEvent("onVolumePageKey", mapOf("direction" to "next"))
        true
      }
      else -> false
    }
  }

  private fun readBatteryHealth(): Map<String, Any?> {
    val ctx = appContext.reactContext ?: return mapOf(
      "levelPct" to 100,
      "isCharging" to false,
      "tempCelsius" to null,
      "thermalStatus" to null
    )
    val intent = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val pct = if (level >= 0 && scale > 0) ((level * 100f) / scale).toInt().coerceIn(0, 100) else 100

    val plugged = intent?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
    val isCharging = plugged != 0

    val tempTenths = intent?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
    val tempCelsius = if (tempTenths != Int.MIN_VALUE) tempTenths / 10.0 else null

    val thermalStatus = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val pm = ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager
      when (pm?.currentThermalStatus) {
        PowerManager.THERMAL_STATUS_NONE -> "none"
        PowerManager.THERMAL_STATUS_LIGHT -> "light"
        PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
        PowerManager.THERMAL_STATUS_SEVERE -> "severe"
        PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
        PowerManager.THERMAL_STATUS_EMERGENCY -> "emergency"
        PowerManager.THERMAL_STATUS_SHUTDOWN -> "shutdown"
        else -> null
      }
    } else {
      null
    }

    return mapOf(
      "levelPct" to pct,
      "isCharging" to isCharging,
      "tempCelsius" to tempCelsius,
      "thermalStatus" to thermalStatus
    )
  }

  private fun startNsd(serviceType: String) {
    stopNsd()
    val ctx = appContext.reactContext ?: return
    val wifi = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
    multicastLock = wifi?.createMulticastLock("deckbridge-nsd")?.apply {
      setReferenceCounted(false)
      acquire()
    }

    val mgr = ctx.getSystemService(Context.NSD_SERVICE) as? NsdManager ?: return
    nsdManager = mgr

    val listener = object : NsdManager.DiscoveryListener {
      override fun onDiscoveryStarted(regType: String) {}
      override fun onDiscoveryStopped(serviceType: String) {}
      override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
        stopNsd()
      }
      override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
      override fun onServiceLost(serviceInfo: NsdServiceInfo) {}

      override fun onServiceFound(serviceInfo: NsdServiceInfo) {
        mgr.resolveService(serviceInfo, object : NsdManager.ResolveListener {
          override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) {}
          override fun onServiceResolved(info: NsdServiceInfo) {
            val hostIp = info.host?.hostAddress ?: return
            val attrs = info.attributes
            val hostName = attrs["host"]?.toString(StandardCharsets.UTF_8) ?: info.serviceName
            val fp = attrs["fp"]?.toString(StandardCharsets.UTF_8) ?: ""
            sendEvent(
              "onServiceDiscovered",
              mapOf(
                "hostName" to hostName,
                "hostIp" to hostIp,
                "port" to info.port,
                "fp" to fp
              )
            )
          }
        })
      }
    }

    discoveryListener = listener
    mgr.discoverServices(serviceType, NsdManager.PROTOCOL_DNS_SD, listener)
  }

  private fun stopNsd() {
    val listener = discoveryListener
    val mgr = nsdManager
    if (listener != null && mgr != null) {
      try {
        mgr.stopServiceDiscovery(listener)
      } catch (_: IllegalArgumentException) {
      }
    }
    discoveryListener = null
    try {
      if (multicastLock?.isHeld == true) {
        multicastLock?.release()
      }
    } catch (_: RuntimeException) {
    }
    multicastLock = null
  }
}

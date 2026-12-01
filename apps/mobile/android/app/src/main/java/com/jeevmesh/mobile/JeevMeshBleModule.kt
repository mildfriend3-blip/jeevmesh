package com.jeevmesh.mobile

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.ParcelUuid
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.util.UUID

/**
 * Android BLE scanner & GATT peer bridge for JeevMesh service discovery.
 * Requires explicit runtime BLUETOOTH_SCAN / BLUETOOTH_CONNECT permission before invocation.
 */
class JeevMeshBleModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "JeevMeshBleModule"

    private var activeCallback: ScanCallback? = null

    @SuppressLint("MissingPermission")
    @ReactMethod
    fun startScan(serviceUuid: String, promise: Promise) {
        try {
            val manager = reactContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter = manager?.adapter
            val scanner = adapter?.bluetoothLeScanner
            if (scanner == null || !adapter.isEnabled) {
                promise.reject("BLE_UNAVAILABLE", "Bluetooth adapter is disabled or unavailable")
                return
            }

            val filter = ScanFilter.Builder()
                .setServiceUuid(ParcelUuid(UUID.fromString(serviceUuid)))
                .build()
            val settings = ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build()

            val callback = object : ScanCallback() {
                override fun onScanResult(callbackType: Int, result: ScanResult) {
                    val map = Arguments.createMap().apply {
                        putString("deviceId", result.device.address)
                        putString("localName", result.device.name ?: "JeevMesh-Node")
                        putInt("rssi", result.rssi)
                    }
                    reactContext
                        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        .emit("JeevMeshBleDiscovered", map)
                }
            }
            activeCallback = callback
            scanner.startScan(listOf(filter), settings, callback)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("BLE_SCAN_ERROR", e.message, e)
        }
    }

    @SuppressLint("MissingPermission")
    @ReactMethod
    fun stopScan(promise: Promise) {
        val manager = reactContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val scanner = manager?.adapter?.bluetoothLeScanner
        activeCallback?.let { scanner?.stopScan(it) }
        activeCallback = null
        promise.resolve(true)
    }

    @ReactMethod
    fun sendEncryptedPacket(deviceAddress: String, packetJson: String, promise: Promise) {
        // Explicit GATT write hook for paired JeevMesh peripheral; physical hardware test required.
        promise.reject(
            "GATT_SESSION_REQUIRED",
            "GATT characteristic write requires an active bonded session with $deviceAddress"
        )
    }
}

package com.jeevmesh.mobile

import android.Manifest
import android.content.pm.PackageManager
import android.telephony.SmsManager
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Cellular SMS fallback module using Android SmsManager.
 * Truthfully reports SENT when handed off to modem, never DELIVERED_CONFIRMED without carrier delivery intent.
 */
class JeevMeshSmsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "JeevMeshSmsModule"

    @ReactMethod
    fun sendEmergencySms(phoneNumber: String, compactPayload: String, promise: Promise) {
        val perm = ContextCompat.checkSelfPermission(reactContext, Manifest.permission.SEND_SMS)
        if (perm != PackageManager.PERMISSION_GRANTED) {
            val res = Arguments.createMap().apply {
                putString("status", "FAILED")
                putString("detail", "SEND_SMS permission not granted by user")
            }
            promise.resolve(res)
            return
        }

        if (compactPayload.length > 160) {
            val res = Arguments.createMap().apply {
                putString("status", "FAILED")
                putString("detail", "Payload exceeds single 160-char SMS segment")
            }
            promise.resolve(res)
            return
        }

        try {
            val smsManager = reactContext.getSystemService(SmsManager::class.java)
            smsManager.sendTextMessage(phoneNumber, null, compactPayload, null, null)
            val res = Arguments.createMap().apply {
                putString("status", "SENT")
                putString("detail", "Handed off to cellular modem; carrier delivery pending")
            }
            promise.resolve(res)
        } catch (e: Exception) {
            val res = Arguments.createMap().apply {
                putString("status", "FAILED")
                putString("detail", e.message ?: "SmsManager dispatch error")
            }
            promise.resolve(res)
        }
    }
}

package com.jeevmesh.mobile

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Hardware-backed Android Keystore AES-256-GCM encrypted storage module for offline SOS records.
 */
class JeevMeshVaultModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "JeevMeshVaultModule"

    private val keyAlias = "jeevmesh_vault_aes256_key"
    private val prefsName = "jeevmesh_encrypted_vault"

    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = ks.getKey(keyAlias, null) as? SecretKey
        if (existing != null) return existing

        val keyGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        keyGen.init(spec)
        return keyGen.generateKey()
    }

    @ReactMethod
    fun encryptAndSave(key: String, jsonPayload: String, promise: Promise) {
        try {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
            val iv = cipher.iv
            val ciphertext = cipher.doFinal(jsonPayload.toByteArray(StandardCharsets.UTF_8))
            val combined = Base64.encodeToString(iv, Base64.NO_WRAP) + ":" +
                Base64.encodeToString(ciphertext, Base64.NO_WRAP)

            reactContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE)
                .edit()
                .putString(key, combined)
                .apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("VAULT_ENCRYPT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun readAndDecrypt(key: String, promise: Promise) {
        try {
            val stored = reactContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE)
                .getString(key, null)
            if (stored == null) {
                promise.resolve(null)
                return
            }
            val parts = stored.split(":")
            if (parts.size != 2) {
                promise.reject("VAULT_CORRUPT", "Malformed encrypted vault entry")
                return
            }
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val ciphertext = Base64.decode(parts[1], Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
            val plaintext = cipher.doFinal(ciphertext)
            promise.resolve(String(plaintext, StandardCharsets.UTF_8))
        } catch (e: Exception) {
            promise.reject("VAULT_DECRYPT_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun wipeAll(promise: Promise) {
        reactContext.getSharedPreferences(prefsName, Context.MODE_PRIVATE).edit().clear().apply()
        promise.resolve(true)
    }
}

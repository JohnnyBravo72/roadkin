package lv.roadkin.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * This phone's own keys for its notifications, as a browser has them: the server seals each message
 * for them (RFC 8291, supabase/functions/notify/webPush.ts), so Google carries it and can't read it.
 * The keys stay in the app's private storage, are in no backup, and go when notifications are off.
 */
final class PushKeys {

    private static final int POINT = 65;
    private static final int HEADER = 21;

    private PushKeys() {}

    private static SharedPreferences kept(Context context) {
        return context.getSharedPreferences("push", Context.MODE_PRIVATE);
    }

    /** Notifications are on in this app. */
    static boolean on(Context context) {
        return kept(context).contains("private");
    }

    static void make(Context context) throws GeneralSecurityException {
        if (on(context)) return;
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair pair = generator.generateKeyPair();
        byte[] auth = new byte[16];
        new SecureRandom().nextBytes(auth);
        kept(context)
            .edit()
            .putString("private", text(pair.getPrivate().getEncoded()))
            .putString("public", text(raw((ECPublicKey) pair.getPublic())))
            .putString("auth", text(auth))
            .commit();
    }

    static void forget(Context context) {
        kept(context).edit().clear().commit();
    }

    static String publicKey(Context context) {
        return kept(context).getString("public", null);
    }

    static String auth(Context context) {
        return kept(context).getString("auth", null);
    }

    /** The message in one aes128gcm record (RFC 8188), as webPush.ts makes it. */
    static String open(Context context, String sealed) throws GeneralSecurityException {
        PrivateKey mine = KeyFactory.getInstance("EC").generatePrivate(
            new PKCS8EncodedKeySpec(bytes(kept(context).getString("private", "")))
        );
        return open(bytes(sealed), mine, bytes(publicKey(context)), bytes(auth(context)));
    }

    static String open(byte[] sealed, PrivateKey mine, byte[] minePublic, byte[] auth) throws GeneralSecurityException {
        if (sealed.length < HEADER + POINT + 17 || sealed[20] != POINT) throw new GeneralSecurityException("not a message");
        byte[] salt = Arrays.copyOfRange(sealed, 0, 16);
        byte[] theirs = Arrays.copyOfRange(sealed, HEADER, HEADER + POINT);

        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(mine);
        agreement.doPhase(point(theirs, mine), true);
        byte[] secret = hkdf(auth, agreement.generateSecret(), join(ascii("WebPush: info\0"), minePublic, theirs), 32);
        byte[] key = hkdf(salt, secret, ascii("Content-Encoding: aes128gcm\0"), 16);
        byte[] nonce = hkdf(salt, secret, ascii("Content-Encoding: nonce\0"), 12);

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
        byte[] padded = cipher.doFinal(sealed, HEADER + POINT, sealed.length - HEADER - POINT);
        // The text, a 2 that marks the last record, then zeros.
        int end = padded.length - 1;
        while (end > 0 && padded[end] == 0) end--;
        return new String(padded, 0, end, StandardCharsets.UTF_8);
    }

    private static PublicKey point(byte[] raw, PrivateKey curveOf) throws GeneralSecurityException {
        if (raw[0] != 4) throw new GeneralSecurityException("not a point");
        ECPoint point = new ECPoint(
            new BigInteger(1, Arrays.copyOfRange(raw, 1, 33)),
            new BigInteger(1, Arrays.copyOfRange(raw, 33, 65))
        );
        return KeyFactory.getInstance("EC").generatePublic(
            new ECPublicKeySpec(point, ((java.security.interfaces.ECPrivateKey) curveOf).getParams())
        );
    }

    private static byte[] raw(ECPublicKey key) {
        byte[] all = new byte[POINT];
        all[0] = 4;
        put(key.getW().getAffineX(), all, 1);
        put(key.getW().getAffineY(), all, 33);
        return all;
    }

    private static void put(BigInteger number, byte[] into, int at) {
        byte[] some = number.toByteArray();
        int length = Math.min(32, some.length);
        System.arraycopy(some, some.length - length, into, at + 32 - length, length);
    }

    /** HKDF for at most 32 bytes (RFC 5869). */
    private static byte[] hkdf(byte[] salt, byte[] secret, byte[] info, int length) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(salt, "HmacSHA256"));
        byte[] first = mac.doFinal(secret);
        mac.init(new SecretKeySpec(first, "HmacSHA256"));
        mac.update(info);
        return Arrays.copyOf(mac.doFinal(new byte[] { 1 }), length);
    }

    private static byte[] join(byte[]... parts) {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        for (byte[] part : parts) all.write(part, 0, part.length);
        return all.toByteArray();
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }

    private static final int URL = Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP;

    private static String text(byte[] bytes) {
        return Base64.encodeToString(bytes, URL);
    }

    private static byte[] bytes(String text) {
        return Base64.decode(text, URL);
    }
}

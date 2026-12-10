package am.aarea.checkin;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class Station {
    record PrinterSettings(String address, int port, LabelSize size) {}

    private static final String KEY_ALIAS = "aarea.station.access.v1";
    static final String CONGRESS_ADDRESS = "https://aarea.am/congress";
    private static final Pattern ASSOCIATION_HOME = Pattern.compile("https://aarea\\.am(?::443)?/?", Pattern.CASE_INSENSITIVE);
    private final SharedPreferences prefs;

    Station(Context context) {
        prefs = context.getSharedPreferences("station", Context.MODE_PRIVATE);
    }

    String origin() { return prefs.getString("origin", ""); }
    String addressForSettings() {
        String saved = origin();
        if (BuildConfig.LAN_TEST) return saved;
        return saved.isEmpty() || ASSOCIATION_HOME.matcher(saved).matches() ? CONGRESS_ADDRESS : saved;
    }
    String printer() { return prefs.getString("printer", ""); }
    int port() { return prefs.getInt("port", 9100); }
    private boolean hasPrinterAndToken() { return prefs.contains("key") && !printer().isEmpty(); }
    boolean configured() { return hasPrinterAndToken() && !origin().isEmpty() && origin().equals(addressForSettings()); }

    LabelSize labelSize() {
        String saved = prefs.getString("labelSize", "");
        for (LabelSize size : LabelSize.values()) {
            if (size.name().equals(saved)) return size;
        }
        // Stations configured before the size selector printed on 75 × 47 mm stock.
        return hasPrinterAndToken() ? LabelSize.LARGE : LabelSize.SMALL;
    }

    PrinterSettings printerSettings() {
        return new PrinterSettings(printer(), port(), labelSize());
    }

    static String normalizeEventAddress(String address) {
        String input = address.trim();
        if (BuildConfig.LAN_TEST) {
            // Use a literal LAN IP from the setup QR. Never resolve a name or follow a redirect.
            String error = "Enter the Mac’s router IP or scan Event address from its offline setup page.";
            URI local;
            try {
                local = new URI(input.contains("://") ? input : "http://" + input);
            } catch (URISyntaxException e) {
                throw new IllegalArgumentException(error);
            }
            if (!"http".equalsIgnoreCase(local.getScheme()) || !privateIpv4(local.getHost())
                    || local.getUserInfo() != null || local.getQuery() != null || local.getFragment() != null
                    || local.getRawAuthority().endsWith(":") || local.getPort() == 0 || local.getPort() > 65535
                    || !("".equals(local.getRawPath()) || "/".equals(local.getRawPath()))) {
                throw new IllegalArgumentException(error);
            }
            return "http://" + local.getHost() + ":" + (local.getPort() == -1 ? 4175 : local.getPort());
        }
        String error = "Enter the full event address, for example " + CONGRESS_ADDRESS + ".";
        URI uri;
        try {
            uri = new URI(input);
            if (uri.getScheme() == null && !input.startsWith("/")) uri = new URI("https://" + input);
            uri = uri.normalize();
        } catch (URISyntaxException e) {
            throw new IllegalArgumentException(error);
        }
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null) {
            throw new IllegalArgumentException(error);
        }
        String path = uri.getRawPath();
        if (path.endsWith("/")) path = path.substring(0, path.length() - 1);
        String eventAddress = "https://" + uri.getRawAuthority() + path;
        return ASSOCIATION_HOME.matcher(eventAddress).matches() ? CONGRESS_ADDRESS : eventAddress;
    }

    private static boolean privateIpv4(String host) {
        if (host == null) return false;
        String[] parts = host.split("\\.", -1);
        if (parts.length != 4) return false;
        for (String part : parts) {
            if (!part.matches("0|[1-9][0-9]{0,2}") || Integer.parseInt(part) > 255) return false;
        }
        int second = Integer.parseInt(parts[1]);
        return parts[0].equals("10") || (parts[0].equals("172") && second >= 16 && second <= 31)
            || (parts[0].equals("192") && second == 168);
    }

    void save(String address, String newKey, String printerIp, String portText, LabelSize size) throws Exception {
        String eventAddress = normalizeEventAddress(address);
        String[] octets = printerIp.trim().split("\\.", -1);
        if (octets.length != 4) throw new IllegalArgumentException("Enter the printer’s IPv4 address.");
        for (String value : octets) {
            if (!value.matches("0|[1-9][0-9]{0,2}") || Integer.parseInt(value) > 255) {
                throw new IllegalArgumentException("Enter the printer’s IPv4 address.");
            }
        }
        int newPort;
        try {
            newPort = Integer.parseInt(portText.trim());
        } catch (NumberFormatException e) {
            newPort = -1;
        }
        if (newPort < 1 || newPort > 65535) throw new IllegalArgumentException("Enter a port from 1 to 65535.");
        boolean changedEvent = !eventAddress.equals(origin());
        if (newKey.trim().isEmpty() && (!configured() || changedEvent)) {
            throw new IllegalArgumentException("Enter the scanner token for this event address.");
        }
        SharedPreferences.Editor changes = prefs.edit().putString("origin", eventAddress)
            .putString("printer", printerIp.trim()).putInt("port", newPort)
            .putString("labelSize", size.name());
        if (!newKey.trim().isEmpty()) {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, secret());
            String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
            byte[] encrypted = cipher.doFinal(newKey.trim().getBytes(StandardCharsets.UTF_8));
            changes.putString("key", iv + "." + Base64.encodeToString(encrypted, Base64.NO_WRAP));
        }
        if (changedEvent) changes.remove("passHash").remove("requestId");
        if (!changes.commit()) throw new IOException("Could not save station settings.");
    }

    String accessKey() throws GeneralSecurityException, IOException {
        String[] parts = prefs.getString("key", "").split("\\.");
        if (parts.length != 2) throw new GeneralSecurityException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
        return new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    // Only the pass fingerprint and request ID survive an interrupted check-in.
    String requestFor(String token) throws GeneralSecurityException, IOException {
        String hash = Base64.encodeToString(MessageDigest.getInstance("SHA-256")
            .digest(token.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        if (hash.equals(prefs.getString("passHash", "")) && prefs.contains("requestId")) {
            return prefs.getString("requestId", "");
        }
        String id = UUID.randomUUID().toString();
        if (!prefs.edit().putString("passHash", hash).putString("requestId", id).commit()) {
            throw new IOException("Could not save the scan request.");
        }
        return id;
    }

    // Clear durably before writing to the printer. A later scan then requires an explicit reprint.
    void finishRequest() throws IOException {
        if (!prefs.edit().remove("passHash").remove("requestId").commit()) {
            throw new IOException("Could not finish the scan request.");
        }
    }

    private SecretKey secret() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) return (SecretKey) store.getKey(KEY_ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
}

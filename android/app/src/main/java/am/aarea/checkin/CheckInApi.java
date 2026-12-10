package am.aarea.checkin;

import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.MalformedURLException;
import java.net.URL;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;

final class CheckInApi {
    static final class Badge {
        final String name;
        final String company;
        final String title;

        Badge(String name, String company, String title) {
            this.name = name;
            this.company = company;
            this.title = title;
        }
    }

    static final class Result {
        final Badge badge;
        final boolean duplicate;
        final String checkedInAt;

        Result(Badge badge, boolean duplicate, String checkedInAt) {
            this.badge = badge;
            this.duplicate = duplicate;
            this.checkedInAt = checkedInAt;
        }
    }

    static final class Denied extends Exception {
        Denied(String message) { super(message); }
    }

    static URL checkInUrl(String eventAddress) throws MalformedURLException {
        return new URL(Station.normalizeEventAddress(eventAddress) + "/api/check-in");
    }

    static Result check(String eventAddress, String key, String token, String requestId) throws Exception {
        HttpURLConnection api = (HttpURLConnection) checkInUrl(eventAddress).openConnection();
        try {
            api.setConnectTimeout(8000);
            api.setReadTimeout(10000);
            api.setInstanceFollowRedirects(false);
            api.setUseCaches(false);
            api.setRequestMethod("POST");
            api.setRequestProperty("Authorization", "Bearer " + key);
            api.setRequestProperty("Content-Type", "application/json");
            api.setRequestProperty("Accept", "application/json");
            api.setDoOutput(true);
            byte[] payload = new JSONObject().put("token", token).put("requestId", requestId)
                .toString().getBytes(StandardCharsets.UTF_8);
            api.setFixedLengthStreamingMode(payload.length);
            try (OutputStream out = api.getOutputStream()) { out.write(payload); }
            int code = api.getResponseCode();
            if (code == 401 || code == 403) throw new Denied("Scanner access denied. Check the event address and scanner token in Station settings.");
            if (code == 400 || code == 404 || code == 410) throw new Denied("This is not a valid approved pass for this event.");
            if (code != 200) throw new IOException("Unexpected check-in response " + code);
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            try (InputStream in = api.getInputStream()) {
                byte[] buffer = new byte[2048];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    if (data.size() + read > 16384) throw new IOException("Response too large.");
                    data.write(buffer, 0, read);
                }
            }
            JSONObject result = new JSONObject(data.toString("UTF-8"));
            String status = result.getString("status");
            if (!status.equals("checked_in") && !status.equals("already_checked_in")) throw new IOException("Unknown check-in status.");
            JSONObject person = result.getJSONObject("attendee");
            Badge badge = new Badge(person.getString("firstName") + " " + person.getString("lastName"),
                person.getString("company"), person.getString("title"));
            return new Result(badge, status.equals("already_checked_in"), result.optString("checkedInAt", ""));
        } finally {
            api.disconnect();
        }
    }
}

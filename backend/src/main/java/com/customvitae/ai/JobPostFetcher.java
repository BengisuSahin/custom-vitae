package com.customvitae.ai;

import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/** Reads a job post's text from a public web page. Many job boards need JavaScript; then the user pastes the text. */
@Component
public class JobPostFetcher {
    private static final int MAX_REDIRECTS = 4;
    private static final int MAX_BYTES = 3_000_000;

    private final HttpClient http = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NEVER) // redirects are checked one by one below
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public String fetchText(String url) {
        URI uri = parse(url);
        try {
            for (int i = 0; i <= MAX_REDIRECTS; i++) {
                requirePublicHost(uri);
                HttpResponse<byte[]> res = http.send(HttpRequest.newBuilder(uri)
                        .timeout(Duration.ofSeconds(15))
                        .header("User-Agent", "Mozilla/5.0 (compatible; CustomVitae/1.0)")
                        .header("Accept", "text/html,application/xhtml+xml")
                        .GET().build(), HttpResponse.BodyHandlers.ofByteArray());
                int code = res.statusCode();
                if (code >= 300 && code < 400) {
                    String loc = res.headers().firstValue("Location")
                            .orElseThrow(() -> new CvGenerationException("The job post link redirected nowhere."));
                    uri = parse(uri.resolve(loc).toString());
                    continue;
                }
                if (code >= 400) {
                    throw new CvGenerationException("Could not open the job post link (HTTP " + code + "). Paste the text instead.");
                }
                byte[] body = res.body();
                if (body.length > MAX_BYTES) {
                    throw new CvGenerationException("That page is too large. Paste the job post text instead.");
                }
                Document doc = Jsoup.parse(new String(body, java.nio.charset.StandardCharsets.UTF_8), uri.toString());
                doc.select("script, style, noscript, nav, header, footer, svg, form").remove();
                String text = doc.body() == null ? "" : doc.body().wholeText()
                        .replaceAll("[ \\t\\x0B\\f\\r]+", " ")
                        .replaceAll("\\n\\s*\\n+", "\n\n").trim();
                if (text.length() < 200) {
                    throw new CvGenerationException(
                            "Couldn't read the job post from that page (it probably needs JavaScript). Paste the text instead.");
                }
                return text.length() > 30_000 ? text.substring(0, 30_000) : text;
            }
            throw new CvGenerationException("The job post link redirected too many times. Paste the text instead.");
        } catch (java.io.IOException e) {
            throw new CvGenerationException("Could not open the job post link. Paste the text instead.", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new CvGenerationException("Fetching the job post was interrupted.", e);
        }
    }

    private static URI parse(String url) {
        try {
            URI uri = URI.create(url.trim());
            String scheme = uri.getScheme();
            if (scheme == null || !(scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https")) || uri.getHost() == null) {
                throw new IllegalArgumentException();
            }
            return uri;
        } catch (IllegalArgumentException e) {
            throw new CvGenerationException("That doesn't look like a web link. Use a full https:// address.");
        }
    }

    /** Blocks links to this computer or the local network. */
    private static void requirePublicHost(URI uri) {
        try {
            for (InetAddress a : InetAddress.getAllByName(uri.getHost())) {
                if (a.isLoopbackAddress() || a.isSiteLocalAddress() || a.isLinkLocalAddress()
                        || a.isAnyLocalAddress() || a.isMulticastAddress()) {
                    throw new CvGenerationException("Links to local or private network addresses are not allowed.");
                }
            }
        } catch (UnknownHostException e) {
            throw new CvGenerationException("Couldn't find that website. Check the link.");
        }
    }
}

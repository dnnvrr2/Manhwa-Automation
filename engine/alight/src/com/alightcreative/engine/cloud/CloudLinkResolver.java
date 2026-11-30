package com.alightcreative.engine.cloud;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Objects;

/**
 * Clean-room deep link resolver and URL generator matching Alight Motion's
 * dynamic link subsystem (LJvx/CU;).
 */
public class CloudLinkResolver {

    public static final String CANONICAL_DOMAIN = "alight.link";
    public static final String FALLBACK_DOMAIN = "alight.page.link";

    public static final String PREFIX_USER_SHARE = "/am/share/u/";
    public static final String PREFIX_SAMPLE = "/sample/";

    public enum LinkType {
        USER_SHARE,
        SAMPLE_PROJECT
    }

    public static class ParsedLink {
        private final LinkType type;
        private final String id;
        private final String source;

        public ParsedLink(LinkType type, String id, String source) {
            this.type = type;
            this.id = id;
            this.source = source != null ? source : "";
        }

        public LinkType getType() {
            return type;
        }

        public String getId() {
            return id;
        }

        public String getSource() {
            return source;
        }
    }

    /**
     * Generates a canonical alight.link project share URL.
     */
    public static String generateShareUrl(String shareId, String source) {
        Objects.requireNonNull(shareId, "shareId cannot be null");
        StringBuilder sb = new StringBuilder("https://").append(CANONICAL_DOMAIN).append(PREFIX_USER_SHARE).append(shareId);
        if (source != null && !source.isEmpty()) {
            sb.append("?source=").append(source);
        }
        return sb.toString();
    }

    /**
     * Generates an official alight.link sample project URL.
     */
    public static String generateSampleUrl(String sampleId, String source) {
        Objects.requireNonNull(sampleId, "sampleId cannot be null");
        StringBuilder sb = new StringBuilder("https://").append(CANONICAL_DOMAIN).append(PREFIX_SAMPLE).append(sampleId);
        if (source != null && !source.isEmpty()) {
            sb.append("?source=").append(source);
        }
        return sb.toString();
    }

    /**
     * Parses and validates a project package URL, enforcing canonical domains
     * and supported path prefixes matching LJvx/CU.x.
     */
    public static ParsedLink parseAndValidate(String urlString) {
        if (urlString == null || urlString.trim().isEmpty()) {
            throw new IllegalArgumentException("URL string cannot be null or empty");
        }

        try {
            URI uri = URI.create(urlString.trim());
            String host = uri.getHost();
            if (host == null || (!host.equalsIgnoreCase(CANONICAL_DOMAIN) && !host.equalsIgnoreCase(FALLBACK_DOMAIN))) {
                throw new IllegalArgumentException("Invalid domain for project link: " + host);
            }

            String path = uri.getPath();
            if (path == null) {
                throw new IllegalArgumentException("Missing URL path in: " + urlString);
            }

            LinkType type;
            String id;
            if (path.startsWith(PREFIX_USER_SHARE)) {
                type = LinkType.USER_SHARE;
                id = path.substring(PREFIX_USER_SHARE.length());
            } else if (path.startsWith(PREFIX_SAMPLE)) {
                type = LinkType.SAMPLE_PROJECT;
                id = path.substring(PREFIX_SAMPLE.length());
            } else {
                throw new IllegalArgumentException("Invalid project package link path: " + path);
            }

            if (id.isEmpty()) {
                throw new IllegalArgumentException("Missing package identifier in path: " + path);
            }

            String source = "";
            String query = uri.getQuery();
            if (query != null && !query.isEmpty()) {
                for (String param : query.split("&")) {
                    String[] pair = param.split("=", 2);
                    if (pair.length == 2 && "source".equalsIgnoreCase(pair[0])) {
                        source = URLDecoder.decode(pair[1], StandardCharsets.UTF_8);
                    }
                }
            }

            return new ParsedLink(type, id, source);
        } catch (Exception e) {
            if (e instanceof IllegalArgumentException) {
                throw (IllegalArgumentException) e;
            }
            throw new IllegalArgumentException("Malformed link URL: " + urlString, e);
        }
    }
}

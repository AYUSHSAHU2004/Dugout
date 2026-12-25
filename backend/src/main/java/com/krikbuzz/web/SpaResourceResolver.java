package com.krikbuzz.web;

import java.io.IOException;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Finds the static file for a path. If there is no such file and the path looks like a
 * page of the UI, returns index.html so the frontend can show that page.
 * Returning null makes Spring throw NoResourceFoundException, which becomes a JSON 404.
 */
public class SpaResourceResolver extends PathResourceResolver {

    // path has no leading slash, for example "api/health" or "assets/index.js".
    @Override
    protected Resource getResource(String path, Resource location) throws IOException {
        Resource file = super.getResource(path, location);
        if (file != null) {
            return file;
        }
        if (isUnder("api", path) || isUnder("ws", path) || looksLikeFile(path)) {
            return null;
        }
        return super.getResource("index.html", location);
    }

    private boolean isUnder(String prefix, String path) {
        return path.equals(prefix) || path.startsWith(prefix + "/");
    }

    private boolean looksLikeFile(String path) {
        String lastPart = path.substring(path.lastIndexOf('/') + 1);
        return lastPart.contains(".");
    }
}

package com.ryogo.mineweb.storage;

import java.nio.file.Path;

public final class SafePathResolver {
	private final Path root;

	public SafePathResolver(Path root) {
		this.root = root.toAbsolutePath().normalize();
	}

	public Path root() {
		return root;
	}

	public Path resolve(String path) {
		String sanitized = path == null ? "" : path.replace('\\', '/').replaceFirst("^/+", "");
		if (sanitized.contains("..") || sanitized.startsWith("~") || sanitized.matches("^[A-Za-z]:.*")) {
			throw new IllegalArgumentException("Unsafe path: " + path);
		}
		Path resolved = root.resolve(sanitized).normalize();
		if (!resolved.startsWith(root)) {
			throw new IllegalArgumentException("Path escapes MineWeb storage: " + path);
		}
		return resolved;
	}
}

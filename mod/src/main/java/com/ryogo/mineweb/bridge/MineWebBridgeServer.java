package com.ryogo.mineweb.bridge;

import com.ryogo.mineweb.MineWebStudio;
import com.ryogo.mineweb.storage.MineWebStorage;
import com.ryogo.mineweb.storage.ProjectRepository;
import com.ryogo.mineweb.util.JsonUtil;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import net.fabricmc.loader.api.FabricLoader;

public final class MineWebBridgeServer {
	private static final MineWebBridgeServer INSTANCE = new MineWebBridgeServer();

	private final MineWebStorage storage = MineWebStorage.getInstance();
	private final RuntimeCommandService runtime = new RuntimeCommandService(storage);
	private HttpServer server;
	private int port = -1;
	private Path frontendDist;

	private MineWebBridgeServer() {
	}

	public static MineWebBridgeServer getInstance() {
		return INSTANCE;
	}

	public synchronized void start() {
		if (server != null) return;
		try {
			server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
			server.createContext("/", this::handle);
			server.setExecutor(Executors.newCachedThreadPool(task -> {
				Thread thread = new Thread(task, "MineWeb Bridge");
				thread.setDaemon(true);
				return thread;
			}));
			server.start();
			port = server.getAddress().getPort();
			frontendDist = findFrontendDist();
			MineWebStudio.LOGGER.info("MineWeb Bridge listening on http://127.0.0.1:{}", port);
		} catch (IOException exception) {
			MineWebStudio.LOGGER.error("プレビューサーバーを起動できませんでした。", exception);
		}
	}

	public String getOsUrl(String computerId, String computerName) {
		start();
		return "http://127.0.0.1:" + port + "/?computerId=" + encode(computerId) + "&computerName=" + encode(computerName);
	}

	private void handle(HttpExchange exchange) throws IOException {
		addCors(exchange.getResponseHeaders());
		if ("OPTIONS".equalsIgnoreCase(exchange.getRequestMethod())) {
			respond(exchange, 204, new byte[0], "text/plain; charset=utf-8");
			return;
		}
		try {
			URI uri = exchange.getRequestURI();
			String path = uri.getPath();
			if (path.startsWith("/api/")) {
				handleApi(exchange, path);
			} else if (path.startsWith("/preview/")) {
				handlePreview(exchange, path);
			} else {
				handleStatic(exchange, path);
			}
		} catch (IllegalArgumentException exception) {
			respondJson(exchange, 400, Map.of("error", exception.getMessage()));
		} catch (IOException exception) {
			MineWebStudio.LOGGER.error("MineWeb Bridge request failed.", exception);
			respondJson(exchange, 500, Map.of("error", exception.getMessage()));
		}
	}

	private void handleApi(HttpExchange exchange, String path) throws IOException {
		String method = exchange.getRequestMethod();
		String[] parts = path.split("/");
		if (parts.length == 4 && "runtime".equals(parts[2])) {
			RuntimeCommandService.CommandRequest request = "GET".equalsIgnoreCase(method)
					? runtimeRequestFromQuery(exchange)
					: JsonUtil.fromJson(readBody(exchange), RuntimeCommandService.CommandRequest.class);
			if ("run".equals(parts[3]) && "POST".equalsIgnoreCase(method)) {
				respondJson(exchange, 200, runtime.run(request));
				return;
			}
			if ("stop".equals(parts[3]) && "POST".equalsIgnoreCase(method)) {
				respondJson(exchange, 200, runtime.stop(request));
				return;
			}
			if ("status".equals(parts[3]) && ("GET".equalsIgnoreCase(method) || "POST".equalsIgnoreCase(method))) {
				respondJson(exchange, 200, runtime.status(request));
				return;
			}
		}

		if (parts.length == 5 && "computers".equals(parts[2]) && "projects".equals(parts[4])) {
			String computerId = decode(parts[3]);
			if ("GET".equalsIgnoreCase(method)) {
				respondJson(exchange, 200, storage.computers().listProjects(computerId));
				return;
			}
			if ("POST".equalsIgnoreCase(method)) {
				ProjectCreateRequest request = JsonUtil.fromJson(readBody(exchange), ProjectCreateRequest.class);
				String name = request == null ? "my-project" : request.projectName;
				respondJson(exchange, 201, storage.computers().createProject(computerId, name));
				return;
			}
		}

		if (parts.length == 5 && "projects".equals(parts[2]) && "tree".equals(parts[4]) && "GET".equalsIgnoreCase(method)) {
			respondJson(exchange, 200, storage.projects().listFiles(decode(parts[3])));
			return;
		}

		if (parts.length == 5 && "projects".equals(parts[2]) && "files".equals(parts[4])) {
			String projectId = decode(parts[3]);
			Map<String, String> query = parseQuery(exchange.getRequestURI().getRawQuery());
			if ("GET".equalsIgnoreCase(method)) {
				String filePath = query.getOrDefault("path", "index.html");
				respondJson(exchange, 200, new FileReadResponse(filePath, storage.projects().readFile(projectId, filePath)));
				return;
			}
			if ("PUT".equalsIgnoreCase(method)) {
				FileWriteRequest request = JsonUtil.fromJson(readBody(exchange), FileWriteRequest.class);
				if (request == null || request.path == null) {
					throw new IllegalArgumentException("path is required");
				}
				storage.projects().writeFile(projectId, request.path, request.content);
				respondJson(exchange, 200, Map.of("ok", true));
				return;
			}
			if ("DELETE".equalsIgnoreCase(method)) {
				storage.projects().deleteFile(projectId, query.getOrDefault("path", ""));
				respondJson(exchange, 200, Map.of("ok", true));
				return;
			}
		}

		if ("/api/health".equals(path)) {
			respondJson(exchange, 200, Map.of("ok", true, "port", port));
			return;
		}

		respondJson(exchange, 404, Map.of("error", "Not found"));
	}

	private void handlePreview(HttpExchange exchange, String path) throws IOException {
		String[] parts = path.split("/", 4);
		if (parts.length < 3) {
			respondJson(exchange, 404, Map.of("error", "Project not found"));
			return;
		}
		String projectId = decode(parts[2]);
		String filePath = parts.length == 4 ? decode(parts[3]) : "index.html";
		Path file = storage.projects().previewFile(projectId, filePath);
		if (!Files.exists(file) || Files.isDirectory(file)) {
			respondJson(exchange, 404, Map.of("error", "File not found"));
			return;
		}
		respond(exchange, 200, Files.readAllBytes(file), contentType(filePath));
	}

	private void handleStatic(HttpExchange exchange, String path) throws IOException {
		Path dist = frontendDist;
		String requested = path.equals("/") ? "index.html" : path.replaceFirst("^/+", "");
		if (dist == null) {
			byte[] resource = readClasspathResource(requested);
			if (resource == null && !"index.html".equals(requested)) {
				resource = readClasspathResource("index.html");
				requested = "index.html";
			}
			if (resource != null) {
				respond(exchange, 200, resource, contentType(requested));
				return;
			}
			respond(exchange, 200, missingBuildHtml(), "text/html; charset=utf-8");
			return;
		}
		Path file = dist.resolve(requested).normalize();
		if (!file.startsWith(dist) || !Files.exists(file) || Files.isDirectory(file)) {
			file = dist.resolve("index.html");
		}
		respond(exchange, 200, Files.readAllBytes(file), contentType(file.getFileName().toString()));
	}

	private Path findFrontendDist() {
		Path gameDir = FabricLoader.getInstance().getGameDir();
		Path userDir = Paths.get(System.getProperty("user.dir", "."));
		for (Path base : new Path[] { gameDir, userDir }) {
			Path current = base.toAbsolutePath().normalize();
			for (int index = 0; index < 8 && current != null; index++) {
				Path candidate = current.resolve("mineweb-os/dist");
				if (Files.exists(candidate.resolve("index.html"))) {
					return candidate;
				}
				current = current.getParent();
			}
		}
		return null;
	}

	private static byte[] readClasspathResource(String requested) throws IOException {
		String clean = requested.replace('\\', '/').replaceFirst("^/+", "");
		if (clean.contains("..")) return null;
		try (InputStream stream = MineWebBridgeServer.class.getClassLoader().getResourceAsStream("mineweb-os/" + clean)) {
			return stream == null ? null : stream.readAllBytes();
		}
	}

	private static byte[] missingBuildHtml() {
		String html = """
				<!DOCTYPE html>
				<html lang="ja">
				<head><meta charset="UTF-8"><title>MineWeb OS</title></head>
				<body style="font-family:sans-serif;background:#10151f;color:white;padding:40px">
				  <h1>MineWeb OS build not found</h1>
				  <p>Run npm run build in mineweb-os, then rebuild or reopen the PC.</p>
				</body>
				</html>
				""";
		return html.getBytes(StandardCharsets.UTF_8);
	}

	private static Map<String, String> parseQuery(String rawQuery) {
		Map<String, String> query = new HashMap<>();
		if (rawQuery == null || rawQuery.isBlank()) return query;
		for (String pair : rawQuery.split("&")) {
			String[] parts = pair.split("=", 2);
			query.put(decode(parts[0]), parts.length > 1 ? decode(parts[1]) : "");
		}
		return query;
	}

	private static String readBody(HttpExchange exchange) throws IOException {
		return new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
	}

	private static RuntimeCommandService.CommandRequest runtimeRequestFromQuery(HttpExchange exchange) {
		Map<String, String> query = parseQuery(exchange.getRequestURI().getRawQuery());
		RuntimeCommandService.CommandRequest request = new RuntimeCommandService.CommandRequest();
		request.projectId = query.getOrDefault("projectId", "");
		request.allowRuntime = true;
		return request;
	}

	private static String encode(String value) {
		return java.net.URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
	}

	private static String decode(String value) {
		return URLDecoder.decode(value == null ? "" : value, StandardCharsets.UTF_8);
	}

	private static void addCors(Headers headers) {
		headers.set("Access-Control-Allow-Origin", "*");
		headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
		headers.set("Access-Control-Allow-Headers", "Content-Type");
	}

	private static void respondJson(HttpExchange exchange, int status, Object body) throws IOException {
		respond(exchange, status, JsonUtil.toJson(body).getBytes(StandardCharsets.UTF_8), "application/json; charset=utf-8");
	}

	private static void respond(HttpExchange exchange, int status, byte[] body, String contentType) throws IOException {
		exchange.getResponseHeaders().set("Content-Type", contentType);
		exchange.sendResponseHeaders(status, body.length);
		try (OutputStream stream = exchange.getResponseBody()) {
			stream.write(body);
		}
	}

	private static String contentType(String path) {
		String lower = path.toLowerCase();
		if (lower.endsWith(".html")) return "text/html; charset=utf-8";
		if (lower.endsWith(".css")) return "text/css; charset=utf-8";
		if (lower.endsWith(".js")) return "text/javascript; charset=utf-8";
		if (lower.endsWith(".json")) return "application/json; charset=utf-8";
		if (lower.endsWith(".svg")) return "image/svg+xml";
		if (lower.endsWith(".png")) return "image/png";
		if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
		if (lower.endsWith(".ttf")) return "font/ttf";
		return "application/octet-stream";
	}

	private static class ProjectCreateRequest {
		String projectName = "my-project";
	}

	private static class FileWriteRequest {
		String path = "";
		String content = "";
	}

	private record FileReadResponse(String path, String content) {
	}
}

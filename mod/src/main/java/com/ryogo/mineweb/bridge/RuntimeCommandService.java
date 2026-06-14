package com.ryogo.mineweb.bridge;

import com.ryogo.mineweb.storage.MineWebStorage;
import com.ryogo.mineweb.storage.SafePathResolver;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

public final class RuntimeCommandService {
	private static final Set<String> ALLOWED_COMMANDS = Set.of("node", "npm", "npx", "pnpm", "yarn");
	private static final long COMMAND_TIMEOUT_SECONDS = 120;
	private static final int MAX_LOG_CHARS = 120_000;

	private final Path runtimeRoot;
	private final Map<String, ManagedProcess> managedProcesses = new ConcurrentHashMap<>();

	public RuntimeCommandService(MineWebStorage storage) {
		this.runtimeRoot = storage.root().resolve("runtime").normalize();
	}

	public CommandResponse run(CommandRequest request) throws IOException {
		validateRequest(request);
		List<String> command = parseCommand(request.commandLine);
		String executable = command.get(0).toLowerCase(Locale.ROOT);
		if (!ALLOWED_COMMANDS.contains(executable)) {
			throw new IllegalArgumentException("Only node/npm/npx/pnpm/yarn commands are allowed.");
		}
		Path workspace = prepareWorkspace(request);
		if (isDevCommand(command)) {
			return startManagedProcess(request, workspace, command);
		}
		return runOneShot(workspace, command);
	}

	public CommandResponse stop(CommandRequest request) {
		String projectId = safeProjectId(request == null ? "" : request.projectId);
		ManagedProcess process = managedProcesses.remove(projectId);
		if (process == null) {
			return CommandResponse.message("No running dev process for this project.");
		}
		process.process.destroy();
		if (process.process.isAlive()) {
			process.process.destroyForcibly();
		}
		CommandResponse response = CommandResponse.message("Stopped " + process.commandLine + ".");
		response.running = false;
		response.output = process.logSnapshot();
		return response;
	}

	public CommandResponse status(CommandRequest request) {
		String projectId = safeProjectId(request == null ? "" : request.projectId);
		ManagedProcess process = managedProcesses.get(projectId);
		if (process == null) {
			return CommandResponse.message("No running dev process for this project.");
		}
		if (!process.process.isAlive()) {
			managedProcesses.remove(projectId);
		}
		CommandResponse response = CommandResponse.message(process.process.isAlive() ? "Dev process is running." : "Dev process exited.");
		response.running = process.process.isAlive();
		response.started = true;
		response.command = process.commandLine;
		response.port = process.port;
		response.previewUrl = process.previewUrl();
		response.output = process.logSnapshot();
		response.startedAt = process.startedAt;
		return response;
	}

	private CommandResponse runOneShot(Path workspace, List<String> command) throws IOException {
		ProcessBuilder builder = processBuilder(workspace, command);
		Process process = builder.start();
		StringBuilder output = new StringBuilder();
		Thread reader = outputReader(process, output);
		boolean finished;
		try {
			finished = process.waitFor(COMMAND_TIMEOUT_SECONDS, TimeUnit.SECONDS);
		} catch (InterruptedException exception) {
			Thread.currentThread().interrupt();
			process.destroyForcibly();
			return CommandResponse.error("Command interrupted.");
		}
		if (!finished) {
			process.destroyForcibly();
		}
		try {
			reader.join(1500);
		} catch (InterruptedException exception) {
			Thread.currentThread().interrupt();
		}
		CommandResponse response = new CommandResponse();
		response.ok = finished && process.exitValue() == 0;
		response.command = String.join(" ", command);
		response.exitCode = finished ? process.exitValue() : -1;
		response.timedOut = !finished;
		response.output = trimOutput(output.toString());
		if (!finished) {
			response.error = "Command timed out after " + COMMAND_TIMEOUT_SECONDS + "s.";
		}
		return response;
	}

	private CommandResponse startManagedProcess(CommandRequest request, Path workspace, List<String> command) throws IOException {
		String projectId = safeProjectId(request.projectId);
		ManagedProcess existing = managedProcesses.remove(projectId);
		if (existing != null) {
			existing.process.destroy();
			if (existing.process.isAlive()) {
				existing.process.destroyForcibly();
			}
		}
		int port = allocatePort();
		List<String> devCommand = withDevServerArgs(command, port);
		ProcessBuilder builder = processBuilder(workspace, devCommand);
		builder.environment().put("PORT", Integer.toString(port));
		builder.environment().put("VITE_PORT", Integer.toString(port));
		builder.environment().put("HOST", "127.0.0.1");
		builder.environment().put("BROWSER", "none");
		Process process = builder.start();
		ManagedProcess managed = new ManagedProcess(String.join(" ", devCommand), process, port);
		managedProcesses.put(projectId, managed);
		outputReader(process, managed.log);
		try {
			Thread.sleep(1500);
		} catch (InterruptedException exception) {
			Thread.currentThread().interrupt();
		}
		if (!process.isAlive()) {
			managedProcesses.remove(projectId);
		}
		CommandResponse response = new CommandResponse();
		response.ok = process.isAlive();
		response.started = true;
		response.running = process.isAlive();
		response.command = managed.commandLine;
		response.port = port;
		response.previewUrl = managed.previewUrl();
		response.output = managed.logSnapshot();
		response.startedAt = managed.startedAt;
		if (!process.isAlive()) {
			response.exitCode = process.exitValue();
			response.error = "Dev process exited immediately.";
		}
		return response;
	}

	private ProcessBuilder processBuilder(Path workspace, List<String> command) {
		ProcessBuilder builder = new ProcessBuilder(command);
		builder.directory(workspace.toFile());
		builder.redirectErrorStream(true);
		return builder;
	}

	private Path prepareWorkspace(CommandRequest request) throws IOException {
		String projectId = safeProjectId(request.projectId);
		Path workspace = runtimeRoot.resolve(projectId).normalize();
		if (!workspace.startsWith(runtimeRoot)) {
			throw new IllegalArgumentException("Unsafe project id.");
		}
		Files.createDirectories(workspace);
		SafePathResolver resolver = new SafePathResolver(workspace);
		if (request.files != null) {
			for (RuntimeFile file : request.files) {
				if (file == null || file.path == null || file.path.isBlank()) continue;
				if (file.path.startsWith("node_modules/") || file.path.equals("node_modules")) continue;
				Path target = resolver.resolve(file.path);
				if ("directory".equals(file.type)) {
					Files.createDirectories(target);
				} else {
					Files.createDirectories(target.getParent());
					Files.writeString(target, file.content == null ? "" : file.content, StandardCharsets.UTF_8);
				}
			}
		}
		return workspace;
	}

	private static void validateRequest(CommandRequest request) {
		if (request == null) {
			throw new IllegalArgumentException("request is required");
		}
		if (!request.allowRuntime) {
			throw new IllegalArgumentException("Advanced Terminal is disabled.");
		}
		if (request.projectId == null || request.projectId.isBlank()) {
			throw new IllegalArgumentException("projectId is required");
		}
		if (request.commandLine == null || request.commandLine.isBlank()) {
			throw new IllegalArgumentException("commandLine is required");
		}
	}

	private static boolean isDevCommand(List<String> command) {
		if (command.size() >= 3 && "npm".equals(command.get(0)) && "run".equals(command.get(1)) && "dev".equals(command.get(2))) {
			return true;
		}
		if (command.size() >= 2 && "npm".equals(command.get(0)) && "start".equals(command.get(1))) {
			return true;
		}
		if (command.size() >= 3 && "pnpm".equals(command.get(0)) && "run".equals(command.get(1)) && "dev".equals(command.get(2))) {
			return true;
		}
		if (command.size() >= 2 && "yarn".equals(command.get(0)) && "dev".equals(command.get(1))) {
			return true;
		}
		return false;
	}

	private static List<String> withDevServerArgs(List<String> command, int port) {
		List<String> output = new ArrayList<>(command);
		String executable = output.get(0);
		if ("npm".equals(executable) || "pnpm".equals(executable)) {
			if (!output.contains("--")) output.add("--");
			output.add("--host");
			output.add("127.0.0.1");
			output.add("--port");
			output.add(Integer.toString(port));
		} else if ("yarn".equals(executable)) {
			output.add("--host");
			output.add("127.0.0.1");
			output.add("--port");
			output.add(Integer.toString(port));
		}
		return output;
	}

	private static Thread outputReader(Process process, StringBuilder output) {
		Thread thread = new Thread(() -> {
			try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
				String line;
				while ((line = reader.readLine()) != null) {
					synchronized (output) {
						output.append(line).append('\n');
						if (output.length() > MAX_LOG_CHARS) {
							output.delete(0, output.length() - MAX_LOG_CHARS);
						}
					}
				}
			} catch (IOException ignored) {
			}
		}, "MineWeb Runtime Output");
		thread.setDaemon(true);
		thread.start();
		return thread;
	}

	private static int allocatePort() throws IOException {
		try (ServerSocket socket = new ServerSocket(0)) {
			socket.setReuseAddress(true);
			return socket.getLocalPort();
		}
	}

	private static String safeProjectId(String projectId) {
		String value = projectId == null || projectId.isBlank() ? "default" : projectId;
		return value.replaceAll("[^A-Za-z0-9._-]", "_");
	}

	private static String trimOutput(String value) {
		if (value == null) return "";
		return value.length() <= MAX_LOG_CHARS ? value : value.substring(value.length() - MAX_LOG_CHARS);
	}

	private static List<String> parseCommand(String commandLine) {
		List<String> tokens = new ArrayList<>();
		StringBuilder current = new StringBuilder();
		boolean quoted = false;
		char quote = 0;
		boolean escaping = false;
		for (int index = 0; index < commandLine.length(); index++) {
			char ch = commandLine.charAt(index);
			if (escaping) {
				current.append(ch);
				escaping = false;
				continue;
			}
			if (ch == '\\') {
				escaping = true;
				continue;
			}
			if (quoted) {
				if (ch == quote) {
					quoted = false;
				} else {
					current.append(ch);
				}
				continue;
			}
			if (ch == '"' || ch == '\'') {
				quoted = true;
				quote = ch;
				continue;
			}
			if (Character.isWhitespace(ch)) {
				if (current.length() > 0) {
					tokens.add(current.toString());
					current.setLength(0);
				}
				continue;
			}
			current.append(ch);
		}
		if (escaping) current.append('\\');
		if (quoted) throw new IllegalArgumentException("Unclosed quote in command.");
		if (current.length() > 0) tokens.add(current.toString());
		if (tokens.isEmpty()) throw new IllegalArgumentException("commandLine is required");
		return tokens;
	}

	public static class CommandRequest {
		public String projectId = "";
		public String projectName = "";
		public String commandLine = "";
		public boolean allowRuntime;
		public List<RuntimeFile> files = List.of();
	}

	public static class RuntimeFile {
		public String path = "";
		public String type = "file";
		public String content = "";
	}

	public static class CommandResponse {
		public boolean ok = true;
		public String command = "";
		public String output = "";
		public String error = "";
		public int exitCode = 0;
		public boolean timedOut;
		public boolean started;
		public boolean running;
		public int port;
		public String previewUrl = "";
		public String startedAt = "";

		static CommandResponse message(String message) {
			CommandResponse response = new CommandResponse();
			response.output = message;
			return response;
		}

		static CommandResponse error(String message) {
			CommandResponse response = new CommandResponse();
			response.ok = false;
			response.error = message;
			response.output = message;
			response.exitCode = -1;
			return response;
		}
	}

	private static final class ManagedProcess {
		private final String commandLine;
		private final Process process;
		private final int port;
		private final String startedAt = Instant.now().toString();
		private final StringBuilder log = new StringBuilder();

		private ManagedProcess(String commandLine, Process process, int port) {
			this.commandLine = commandLine;
			this.process = process;
			this.port = port;
		}

		private String previewUrl() {
			return "http://127.0.0.1:" + port + "/";
		}

		private String logSnapshot() {
			synchronized (log) {
				return trimOutput(log.toString());
			}
		}
	}
}

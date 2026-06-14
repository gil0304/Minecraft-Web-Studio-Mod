package com.ryogo.mineweb.storage;

import com.ryogo.mineweb.util.JsonUtil;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

public final class ProjectRepository {
	private static final String INDEX_HTML = """
			<!DOCTYPE html>
			<html lang="ja">
			<head>
			  <meta charset="UTF-8" />
			  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
			  <title>MineWeb Site</title>
			  <link rel="stylesheet" href="./style.css" />
			</head>
			<body>
			  <h1>Hello MineWeb</h1>
			  <p>Minecraftの中で作ったWebサイトです。</p>
			  <button id="button">Click</button>
			  <script src="./script.js"></script>
			</body>
			</html>
			""";

	private static final String STYLE_CSS = """
			body {
			  margin: 0;
			  padding: 40px;
			  font-family: sans-serif;
			  background: #10151f;
			  color: white;
			}

			h1 {
			  color: #6ee7ff;
			}

			button {
			  padding: 12px 20px;
			  border: none;
			  border-radius: 8px;
			  cursor: pointer;
			}
			""";

	private static final String SCRIPT_JS = """
			const button = document.getElementById("button");

			button.addEventListener("click", () => {
			  alert("Hello from Minecraft!");
			});
			""";

	private final SafePathResolver resolver;

	public ProjectRepository(SafePathResolver resolver) {
		this.resolver = resolver;
	}

	public ProjectInfo createProject(String computerId, String projectName) throws IOException {
		String projectId = UUID.randomUUID().toString();
		long now = System.currentTimeMillis();
		ProjectInfo project = new ProjectInfo();
		project.projectId = projectId;
		project.projectName = projectName == null || projectName.isBlank() ? "my-project" : projectName;
		project.createdAt = now;
		project.updatedAt = now;
		project.entryFile = "index.html";
		project.description = "";
		project.isPublished = false;

		Path projectRoot = projectRoot(computerId, projectId);
		Path filesRoot = projectRoot.resolve("files");
		Files.createDirectories(filesRoot.resolve("assets"));
		Files.writeString(filesRoot.resolve("index.html"), INDEX_HTML, StandardCharsets.UTF_8);
		Files.writeString(filesRoot.resolve("style.css"), STYLE_CSS, StandardCharsets.UTF_8);
		Files.writeString(filesRoot.resolve("script.js"), SCRIPT_JS, StandardCharsets.UTF_8);
		JsonUtil.write(projectRoot.resolve("project.json"), project);
		return project;
	}

	public List<ProjectInfo> listProjects(String computerId) throws IOException {
		Path projectsRoot = resolver.resolve("worlds/local/computers/" + computerId + "/projects");
		if (!Files.exists(projectsRoot)) {
			return List.of();
		}
		List<ProjectInfo> output = new ArrayList<>();
		try (Stream<Path> stream = Files.list(projectsRoot)) {
			for (Path child : stream.filter(Files::isDirectory).toList()) {
				Path projectJson = child.resolve("project.json");
				if (Files.exists(projectJson)) {
					output.add(JsonUtil.read(projectJson, ProjectInfo.class));
				}
			}
		}
		output.sort(Comparator.comparing(project -> project.projectName));
		return output;
	}

	public String readFile(String projectId, String path) throws IOException {
		return Files.readString(filePath(projectId, path), StandardCharsets.UTF_8);
	}

	public void writeFile(String projectId, String path, String content) throws IOException {
		Path target = filePath(projectId, path);
		Files.createDirectories(target.getParent());
		Files.writeString(target, content == null ? "" : content, StandardCharsets.UTF_8);
		touchProject(projectId);
	}

	public void deleteFile(String projectId, String path) throws IOException {
		Path target = filePath(projectId, path);
		if (Files.isDirectory(target)) {
			try (Stream<Path> stream = Files.walk(target)) {
				for (Path child : stream.sorted(Comparator.reverseOrder()).toList()) {
					Files.deleteIfExists(child);
				}
			}
		} else {
			Files.deleteIfExists(target);
		}
		touchProject(projectId);
	}

	public List<FileInfo> listFiles(String projectId) throws IOException {
		Path filesRoot = projectRootById(projectId).resolve("files");
		if (!Files.exists(filesRoot)) {
			return List.of();
		}
		List<FileInfo> files = new ArrayList<>();
		try (Stream<Path> stream = Files.walk(filesRoot)) {
			for (Path path : stream.filter(item -> !item.equals(filesRoot)).toList()) {
				FileInfo file = new FileInfo();
				file.path = filesRoot.relativize(path).toString().replace('\\', '/');
				file.name = path.getFileName().toString();
				file.type = Files.isDirectory(path) ? "directory" : "file";
				file.size = Files.isDirectory(path) ? 0 : Files.size(path);
				file.updatedAt = Files.getLastModifiedTime(path).toMillis();
				files.add(file);
			}
		}
		files.sort(Comparator.comparing(file -> file.path));
		return files;
	}

	public Path previewFile(String projectId, String path) throws IOException {
		return filePath(projectId, path);
	}

	private void touchProject(String projectId) throws IOException {
		Path root = projectRootById(projectId);
		Path json = root.resolve("project.json");
		if (!Files.exists(json)) return;
		ProjectInfo project = JsonUtil.read(json, ProjectInfo.class);
		project.updatedAt = System.currentTimeMillis();
		JsonUtil.write(json, project);
	}

	private Path filePath(String projectId, String path) throws IOException {
		Path filesRoot = projectRootById(projectId).resolve("files");
		return new SafePathResolver(filesRoot).resolve(path);
	}

	private Path projectRoot(String computerId, String projectId) {
		return resolver.resolve("worlds/local/computers/" + computerId + "/projects/" + projectId);
	}

	private Path projectRootById(String projectId) throws IOException {
		Path computersRoot = resolver.resolve("worlds/local/computers");
		if (!Files.exists(computersRoot)) {
			throw new IOException("Project not found: " + projectId);
		}
		try (Stream<Path> stream = Files.walk(computersRoot, 4)) {
			return stream
					.filter(Files::isDirectory)
					.filter(path -> path.getFileName().toString().equals(projectId))
					.findFirst()
					.orElseThrow(() -> new IOException("Project not found: " + projectId));
		}
	}

	public static class ProjectInfo {
		public String projectId = "";
		public String projectName = "";
		public long createdAt;
		public long updatedAt;
		public String entryFile = "index.html";
		public String description = "";
		public boolean isPublished;
	}

	public static class FileInfo {
		public String path = "";
		public String name = "";
		public String type = "file";
		public long size;
		public long updatedAt;
	}
}

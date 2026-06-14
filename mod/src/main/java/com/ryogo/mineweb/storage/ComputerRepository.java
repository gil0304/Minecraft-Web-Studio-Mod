package com.ryogo.mineweb.storage;

import com.ryogo.mineweb.util.JsonUtil;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

public final class ComputerRepository {
	private final SafePathResolver resolver;
	private final ProjectRepository projects;

	public ComputerRepository(SafePathResolver resolver, ProjectRepository projects) {
		this.resolver = resolver;
		this.projects = projects;
	}

	public ComputerConfig ensureComputer(String computerId, String computerName, String ownerPlayerUuid) throws IOException {
		Path configPath = configPath(computerId);
		if (Files.exists(configPath)) {
			return JsonUtil.read(configPath, ComputerConfig.class);
		}
		long now = System.currentTimeMillis();
		ComputerConfig config = new ComputerConfig();
		config.computerId = computerId;
		config.computerName = computerName == null || computerName.isBlank() ? "My Computer" : computerName;
		config.ownerPlayerUuid = ownerPlayerUuid == null ? "" : ownerPlayerUuid;
		config.createdAt = now;
		config.updatedAt = now;
		config.permissionMode = "OWNER_ONLY";
		config.settings = new ComputerSettings();
		ProjectRepository.ProjectInfo project = projects.createProject(computerId, "my-project");
		config.defaultProjectId = project.projectId;
		JsonUtil.write(configPath, config);
		return config;
	}

	public List<ProjectRepository.ProjectInfo> listProjects(String computerId) throws IOException {
		ensureComputer(computerId, "My Computer", "");
		return projects.listProjects(computerId);
	}

	public ProjectRepository.ProjectInfo createProject(String computerId, String projectName) throws IOException {
		ensureComputer(computerId, "My Computer", "");
		return projects.createProject(computerId, projectName);
	}

	private Path configPath(String computerId) {
		return resolver.resolve("worlds/local/computers/" + computerId + "/config.json");
	}

	public static class ComputerConfig {
		public String computerId = "";
		public String computerName = "My Computer";
		public String ownerPlayerUuid = "";
		public long createdAt;
		public long updatedAt;
		public String permissionMode = "OWNER_ONLY";
		public String defaultProjectId = "";
		public ComputerSettings settings = new ComputerSettings();
	}

	public static class ComputerSettings {
		public String theme = "dark";
		public int fontSize = 14;
		public boolean autoSave = true;
		public boolean allowExternalWebsites = true;
	}
}

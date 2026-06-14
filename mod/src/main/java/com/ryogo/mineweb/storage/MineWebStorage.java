package com.ryogo.mineweb.storage;

import java.nio.file.Path;
import net.fabricmc.loader.api.FabricLoader;

public final class MineWebStorage {
	private static final MineWebStorage INSTANCE = new MineWebStorage();

	private final Path root;
	private final SafePathResolver resolver;
	private final ComputerRepository computers;
	private final ProjectRepository projects;

	private MineWebStorage() {
		root = FabricLoader.getInstance().getGameDir().resolve("mineweb").normalize();
		resolver = new SafePathResolver(root);
		projects = new ProjectRepository(resolver);
		computers = new ComputerRepository(resolver, projects);
	}

	public static MineWebStorage getInstance() {
		return INSTANCE;
	}

	public Path root() {
		return root;
	}

	public ComputerRepository computers() {
		return computers;
	}

	public ProjectRepository projects() {
		return projects;
	}
}

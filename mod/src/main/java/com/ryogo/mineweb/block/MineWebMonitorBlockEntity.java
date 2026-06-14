package com.ryogo.mineweb.block;

import com.ryogo.mineweb.registry.ModBlockEntities;
import java.util.UUID;
import net.minecraft.block.Block;
import net.minecraft.block.BlockState;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.registry.RegistryWrapper;
import net.minecraft.util.math.BlockPos;

public class MineWebMonitorBlockEntity extends BlockEntity {
	private String monitorId = UUID.randomUUID().toString();
	private String linkedComputerId = "";
	private String displayMode = "PROJECT_PREVIEW";
	private String projectId = "";
	private String entryFile = "index.html";
	private boolean publicView = true;

	public MineWebMonitorBlockEntity(BlockPos pos, BlockState state) {
		super(ModBlockEntities.MINEWEB_MONITOR, pos, state);
	}

	public String getMonitorId() {
		return monitorId;
	}

	public String getLinkedComputerId() {
		return linkedComputerId;
	}

	public String getProjectId() {
		return projectId;
	}

	public String getEntryFile() {
		return entryFile;
	}

	public boolean isPublicView() {
		return publicView;
	}

	public void linkTo(String computerId, String projectId) {
		linkedComputerId = computerId;
		this.projectId = projectId == null ? "" : projectId;
		entryFile = "index.html";
		markDirty();
		if (world != null) {
			world.updateListeners(pos, getCachedState(), getCachedState(), Block.NOTIFY_LISTENERS);
		}
	}

	@Override
	protected void readNbt(NbtCompound nbt, RegistryWrapper.WrapperLookup registries) {
		super.readNbt(nbt, registries);
		monitorId = nbt.contains("monitorId") ? nbt.getString("monitorId") : UUID.randomUUID().toString();
		linkedComputerId = nbt.getString("linkedComputerId");
		displayMode = nbt.contains("displayMode") ? nbt.getString("displayMode") : "PROJECT_PREVIEW";
		projectId = nbt.getString("projectId");
		entryFile = nbt.contains("entryFile") ? nbt.getString("entryFile") : "index.html";
		publicView = !nbt.contains("isPublicView") || nbt.getBoolean("isPublicView");
	}

	@Override
	protected void writeNbt(NbtCompound nbt, RegistryWrapper.WrapperLookup registries) {
		super.writeNbt(nbt, registries);
		nbt.putString("monitorId", monitorId);
		nbt.putString("linkedComputerId", linkedComputerId);
		nbt.putString("displayMode", displayMode);
		nbt.putString("projectId", projectId);
		nbt.putString("entryFile", entryFile);
		nbt.putBoolean("isPublicView", publicView);
	}
}

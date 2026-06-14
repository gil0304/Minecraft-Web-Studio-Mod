package com.ryogo.mineweb.block;

import com.ryogo.mineweb.registry.ModBlockEntities;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import net.minecraft.block.BlockState;
import net.minecraft.block.entity.BlockEntity;
import net.minecraft.entity.player.PlayerEntity;
import net.minecraft.nbt.NbtCompound;
import net.minecraft.nbt.NbtElement;
import net.minecraft.nbt.NbtList;
import net.minecraft.registry.RegistryWrapper;
import net.minecraft.util.math.BlockPos;

public class MineWebPcBlockEntity extends BlockEntity {
	private String computerId = "";
	private String ownerPlayerUuid = "";
	private String computerName = "My Computer";
	private long createdAt;
	private long lastOpenedAt;
	private String permissionMode = "OWNER_ONLY";
	private String defaultProjectId = "";
	private final List<String> linkedMonitorIds = new ArrayList<>();

	public MineWebPcBlockEntity(BlockPos pos, BlockState state) {
		super(ModBlockEntities.MINEWEB_PC, pos, state);
	}

	public void ensureInitialized(PlayerEntity player) {
		long now = System.currentTimeMillis();
		if (computerId.isBlank()) {
			computerId = UUID.randomUUID().toString();
			createdAt = now;
		}
		if (ownerPlayerUuid.isBlank()) {
			ownerPlayerUuid = player.getUuidAsString();
		}
		if (defaultProjectId.isBlank()) {
			defaultProjectId = UUID.randomUUID().toString();
		}
		lastOpenedAt = now;
		markDirty();
	}

	public boolean canEdit(PlayerEntity player) {
		return switch (permissionMode) {
			case "PUBLIC_EDIT" -> true;
			case "PUBLIC_VIEW_ONLY", "TRUSTED_PLAYERS", "OWNER_ONLY" -> ownerPlayerUuid.equals(player.getUuidAsString());
			default -> false;
		};
	}

	public String getComputerId() {
		return computerId;
	}

	public String getOwnerPlayerUuid() {
		return ownerPlayerUuid;
	}

	public String getComputerName() {
		return computerName;
	}

	public String getPermissionMode() {
		return permissionMode;
	}

	public String getDefaultProjectId() {
		return defaultProjectId;
	}

	@Override
	protected void readNbt(NbtCompound nbt, RegistryWrapper.WrapperLookup registries) {
		super.readNbt(nbt, registries);
		computerId = nbt.getString("computerId");
		ownerPlayerUuid = nbt.getString("ownerPlayerUuid");
		computerName = nbt.contains("computerName") ? nbt.getString("computerName") : "My Computer";
		createdAt = nbt.getLong("createdAt");
		lastOpenedAt = nbt.getLong("lastOpenedAt");
		permissionMode = nbt.contains("permissionMode") ? nbt.getString("permissionMode") : "OWNER_ONLY";
		defaultProjectId = nbt.getString("defaultProjectId");
		linkedMonitorIds.clear();
		NbtList monitors = nbt.getList("linkedMonitorIds", NbtElement.STRING_TYPE);
		for (int index = 0; index < monitors.size(); index++) {
			linkedMonitorIds.add(monitors.getString(index));
		}
	}

	@Override
	protected void writeNbt(NbtCompound nbt, RegistryWrapper.WrapperLookup registries) {
		super.writeNbt(nbt, registries);
		nbt.putString("computerId", computerId);
		nbt.putString("ownerPlayerUuid", ownerPlayerUuid);
		nbt.putString("computerName", computerName);
		nbt.putLong("createdAt", createdAt);
		nbt.putLong("lastOpenedAt", lastOpenedAt);
		nbt.putString("permissionMode", permissionMode);
		nbt.putString("defaultProjectId", defaultProjectId);
		NbtList monitors = new NbtList();
		for (String monitorId : linkedMonitorIds) {
			monitors.add(net.minecraft.nbt.NbtString.of(monitorId));
		}
		nbt.put("linkedMonitorIds", monitors);
	}
}

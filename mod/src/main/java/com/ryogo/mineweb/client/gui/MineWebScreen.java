package com.ryogo.mineweb.client.gui;

import com.cinemamod.mcef.MCEF;
import com.cinemamod.mcef.MCEFBrowser;
import com.mojang.blaze3d.systems.RenderSystem;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.gl.ShaderProgramKeys;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.render.BufferBuilder;
import net.minecraft.client.render.BufferRenderer;
import net.minecraft.client.render.Tessellator;
import net.minecraft.client.render.VertexFormat;
import net.minecraft.client.render.VertexFormats;
import net.minecraft.text.Text;
import org.lwjgl.glfw.GLFW;

public class MineWebScreen extends Screen {
	private static final int MARGIN = 8;

	private final String url;
	private MCEFBrowser browser;
	private String failureMessage = "";

	public MineWebScreen(String computerName, String url) {
		super(Text.literal(computerName == null || computerName.isBlank() ? "MineWeb OS" : computerName));
		this.url = url;
	}

	@Override
	protected void init() {
		super.init();
		if (browser != null) return;
		try {
			if (!MCEF.isInitialized()) {
				MCEF.initialize();
			}
			browser = MCEF.createBrowser(url, true);
			browser.useBrowserControls(false);
			resizeBrowser();
		} catch (Throwable throwable) {
			failureMessage = "ブラウザエンジンの起動に失敗しました。MCEFが正しく導入されているか確認してください。";
		}
	}

	@Override
	public void resize(MinecraftClient client, int width, int height) {
		super.resize(client, width, height);
		resizeBrowser();
	}

	@Override
	public void removed() {
		if (browser != null) {
			browser.close();
			browser = null;
		}
		super.removed();
	}

	@Override
	public boolean shouldPause() {
		return false;
	}

	@Override
	public boolean shouldCloseOnEsc() {
		return true;
	}

	@Override
	public void render(DrawContext context, int mouseX, int mouseY, float delta) {
		renderBackground(context, mouseX, mouseY, delta);
		if (browser == null) {
			context.drawCenteredTextWithShadow(textRenderer, Text.literal(failureMessage), width / 2, height / 2, 0xFFFFFFFF);
			return;
		}
		RenderSystem.disableDepthTest();
		RenderSystem.setShader(ShaderProgramKeys.POSITION_TEX_COLOR);
		RenderSystem.setShaderTexture(0, browser.getRenderer().getTextureID());
		BufferBuilder buffer = Tessellator.getInstance().begin(VertexFormat.DrawMode.QUADS, VertexFormats.POSITION_TEXTURE_COLOR);
		float left = MARGIN;
		float top = MARGIN;
		float right = width - MARGIN;
		float bottom = height - MARGIN;
		buffer.vertex(left, bottom, 0).texture(0, 1).color(255, 255, 255, 255);
		buffer.vertex(right, bottom, 0).texture(1, 1).color(255, 255, 255, 255);
		buffer.vertex(right, top, 0).texture(1, 0).color(255, 255, 255, 255);
		buffer.vertex(left, top, 0).texture(0, 0).color(255, 255, 255, 255);
		BufferRenderer.drawWithGlobalProgram(buffer.end());
		RenderSystem.setShaderTexture(0, 0);
		RenderSystem.enableDepthTest();
	}

	@Override
	public boolean mouseClicked(double mouseX, double mouseY, int button) {
		if (browser != null) {
			browser.sendMousePress(browserMouseX(mouseX), browserMouseY(mouseY), button);
			browser.setFocus(true);
		}
		return true;
	}

	@Override
	public boolean mouseReleased(double mouseX, double mouseY, int button) {
		if (browser != null) {
			browser.sendMouseRelease(browserMouseX(mouseX), browserMouseY(mouseY), button);
			browser.setFocus(true);
		}
		return true;
	}

	@Override
	public void mouseMoved(double mouseX, double mouseY) {
		if (browser != null) {
			browser.sendMouseMove(browserMouseX(mouseX), browserMouseY(mouseY));
		}
		super.mouseMoved(mouseX, mouseY);
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double horizontalAmount, double verticalAmount) {
		if (browser != null) {
			browser.sendMouseWheel(browserMouseX(mouseX), browserMouseY(mouseY), verticalAmount, 0);
			browser.setFocus(true);
		}
		return true;
	}

	@Override
	public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
		if (keyCode == GLFW.GLFW_KEY_ESCAPE) {
			close();
			return true;
		}
		if (browser != null) {
			browser.sendKeyPress(keyCode, scanCode, modifiers);
			browser.setFocus(true);
		}
		return true;
	}

	@Override
	public boolean keyReleased(int keyCode, int scanCode, int modifiers) {
		if (browser != null) {
			browser.sendKeyRelease(keyCode, scanCode, modifiers);
			browser.setFocus(true);
		}
		return true;
	}

	@Override
	public boolean charTyped(char chr, int modifiers) {
		if (chr == 0) return false;
		if (browser != null) {
			browser.sendKeyTyped(chr, modifiers);
			browser.setFocus(true);
		}
		return true;
	}

	private int browserMouseX(double mouseX) {
		return (int) ((mouseX - MARGIN) * scaleFactor());
	}

	private int browserMouseY(double mouseY) {
		return (int) ((mouseY - MARGIN) * scaleFactor());
	}

	private void resizeBrowser() {
		if (browser == null || client == null || width <= MARGIN * 2 || height <= MARGIN * 2) return;
		browser.resize((int) ((width - MARGIN * 2) * scaleFactor()), (int) ((height - MARGIN * 2) * scaleFactor()));
	}

	private double scaleFactor() {
		return client == null ? 1.0D : client.getWindow().getScaleFactor();
	}
}

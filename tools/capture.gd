extends SceneTree

var game
var out := ""

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	out=OS.get_environment("CAPTURE_DIR")
	if out.is_empty(): out="res://build/captures"
	DirAccess.make_dir_recursive_absolute(out)
	root.size=Vector2i(780,1688)
	game=load("res://main.tscn").instantiate()
	root.add_child(game)
	await _settle(16)
	await tap(4)
	await tap(3)
	await tap(5)
	if not _expect(game.route.cells[4]==2 and game.route.waiting.is_empty(),"Tap target and boarding"):
		return
	await advance()
	await tap(0)
	await _snap("01-sol")
	await tap(1)
	await advance()
	await tap(7)
	if not _expect(game.route.stop==2 and game.route.blocked()==2 and game.carriage.biome==1,"Rain encounter keeps actual rule and has two blocked riders"):
		return
	await _snap("02-lluvia")
	var weather_check: Dictionary = game.route.snapshot()
	for example in [0,5,2]:
		game.carriage.weather(example,false)
		if not _expect(game.route.snapshot()==weather_check,"Weather never mutates the route, score or riders"):
			return
	game.ready_button.pressed.emit()
	if not _expect(game.route.stop==2,"A real pressed Close doors button does not advance when blocked"):
		return
	await _settle(3)
	await tap(3)
	await _snap("move_000")
	game._tap(11)
	for j in range(1,20):
		await RenderingServer.frame_post_draw
		if j%2==1:
			_save("move_%03d" % j)
	if not _expect(game.route.cells[11]==4 and game.route.blocked()==0,"Moving away from a real door frees both passengers"):
		return
	await advance()
	await advance()
	await advance()
	if not _expect(game.route.stop==5 and game.carriage.biome==2,"Snow route stage"):
		return
	await _snap("03-nieve")
	await advance()
	await advance()
	await advance()
	if not _expect(game.route.finished and game.route.delivered>=4,"Finished all eight stations"):
		return
	await _snap("04-terminal")
	await _cover()
	print("Playable Godot capture checks: PASS")
	quit(0)

func tap(index: int) -> void:
	var local: Vector2 = game.carriage.camera.unproject_position(game.carriage.spot(index)+Vector3(0,.14 if game.route.cells[index]==-1 else .43,0))
	if game.carriage.hit(local)!=index:
		push_error("Cell hit ambiguity: %d" % index)
	var event := InputEventMouseButton.new()
	event.position=local
	event.button_index=MOUSE_BUTTON_LEFT
	event.pressed=true
	game._hit(event)
	await _settle(11)

func advance() -> void:
	game.ready_button.pressed.emit()
	await _settle(11)

func _settle(count: int) -> void:
	for _i in range(count):
		await RenderingServer.frame_post_draw

func _snap(name: String) -> void:
	await _settle(3)
	_save(name)

func _save(name: String) -> void:
	root.get_texture().get_image().save_png(out.path_join(name+".png"))

func _expect(ok: bool, what: String) -> bool:
	if not ok:
		printerr("Capture failed: ",what)
		quit(1)
	return ok

func _cover() -> void:
	game.carriage.weather(0,true)
	game.carriage.exterior.hide()
	game.carriage.setup([2,4,5,2,4,3,-1,6,-1,7,5,-1])
	game.view.stretch=false
	var tile: SubViewport = game.carriage.get_viewport()
	tile.size=Vector2i(1024,1024)
	game.carriage.camera.size=11.6
	await _settle(5)
	tile.get_texture().get_image().save_png(out.path_join("cover-raw.png"))

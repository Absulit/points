import UniformKeys from './UniformKeys.js';
import VertexBufferInfo from './VertexBufferInfo.js';
import Coordinate from './coordinate.js';
import RGBAColor from './color.js';
import Clock from './clock.js';
import defaultStructs from './core/defaultStructs.js';
import defaultFunctions from './core/defaultFunctions.js';
import { dataSize, getArrayTypeData, isArray, typeSizes } from './data-size.js';
import { loadImage, strToImage } from './texture-string.js';
import LayersArray from './LayersArray.js';
import UniformsArray from './UniformsArray.js';
import getStorageAccessMode, { bindingModes, entriesModes } from './storage-accessmode.js';
import { cross, dot, normalize, sub } from './matrix.js';
import { clearCache, elToImage, getCSS } from './texture-element.js';
import PresentationFormat from './PresentationFormat.js';
import ScaleMode from './ScaleMode.js';
import Uniform from './Uniform.js';
import Storage from './Storage.js';
import Constant from './Constant.js';
import Uniforms from './Uniforms.js';
import Storages from './Storages.js';
import Constants from './Constants.js';
import RenderPass, { PrimitiveTopology, LoadOp, CullMode, FrontFace } from './RenderPass.js';
import ArrayBufferWriter from './core/ArrayBufferWriter.js';

/**
 * Main class Points, this is the entry point of an application with this library.
 * @example
 * import Points from 'points';
 * const points = new Points('canvas');
 *
 * let renderPasses = [
 *     new RenderPass(vert1, frag1, compute1),
 *     new RenderPass(vert2, frag2, compute2)
 * ];
 *
 * await points.init(renderPasses);
 * points.update(update);
 *
 * function update() {
 * // update uniforms and other animation variables
 * }
 *
 */
class Points {
    #canvasId = null;
    #canvas = null;
    /** @type {GPUAdapter} */
    #adapter = null;
    /** @type {GPUDevice} */
    #device = null;
    #context = null;
    #presentationFormat = null;
    /** @type {Array<RenderPass>} */
    #renderPasses = null;
    #postRenderPasses = [];
    #presentationSize = null;
    #numColumns = 1;
    #numRows = 1;
    #commandsFinished = [];
    #uniforms = new Uniforms();
    #meshUniforms = new UniformsArray();
    #cameraUniforms = new UniformsArray();
    #constants = new Constants();
    #storages = new Storages();
    #samplers = [];
    #textures2d = [];
    #texturesDepth2d = [];
    #texturesToCopy = [];
    #textures2dArray = [];
    #texturesExternal = [];
    #texturesStorage2d = [];
    #bindingTextures = [];
    #layers = new LayersArray();
    #clock = new Clock();
    #time = 0;
    #delta = 0;
    #epoch = 0;
    #mouse = [0, 0];
    #mouseNormalized = [0, 0];
    #mouseDown = false;
    #mouseClick = false;
    #mouseWheel = false;
    #mouseDelta = [0, 0];
    #screen = [0, 0];
    #ratios;
    #fullscreen = false;
    #fitWindow = false;
    #lastFitWindow = false;
    #sounds = []; // audio
    #events = new Map();
    #events_ids = 0;
    #dataSize = null;
    #screenResized = false;
    #textureUpdated = false;
    #animationFrameId = null;
    #updateCallback = null;
    #imports = [];
    #initialized = false;
    #debug = true;
    #scaleMode = ScaleMode.HEIGHT;
    #abortController = null;
    #canvasWidth = null;
    #canvasHeight = null;
    #pingPongEnabled = false;
    #isPingPongRequested = false;


    /**
     * Constructor of `Points`.
     * Set a width and height to be used if no `fitWindow` is called, and also
     * to be used by the `ScaleMode` to decide how to resize the screen content.
     * @param {String} canvasId id of an existing canvas
     * @param {Number} width default width
     * @param {Number} height default height
     */
    constructor(canvasId, width = 800, height = 800) {
        this.#canvasWidth = width;
        this.#canvasHeight = height;
        this.#canvasId = canvasId;
        this.#canvas = document.getElementById(this.#canvasId);
        this.#baseInit();
        Object.seal(this);
    }

    #baseInit() {
        this.#scaleMode = ScaleMode.HEIGHT;
        this.#presentationFormat = null;
        this.#abortController = new AbortController();
        const { signal } = this.#abortController;
        const listenerOptions = { signal };
        if (this.#canvasId) {
            this.#canvas.addEventListener('click', e => {
                this.#mouseClick = true;
                this.setUniform(UniformKeys.MOUSE_CLICK, this.#mouseClick);
            }, listenerOptions);
            this.#canvas.addEventListener('mousemove', this.#onMouseMove, {
                passive: true, signal
            });
            this.#canvas.addEventListener('mousedown', e => {
                this.#mouseDown = true;
                this.setUniform(UniformKeys.MOUSE_DOWN, this.#mouseDown);
            }, listenerOptions);
            this.#canvas.addEventListener('mouseup', e => {
                this.#mouseDown = false;
                this.setUniform(UniformKeys.MOUSE_DOWN, this.#mouseDown);
            }, listenerOptions);
            this.#canvas.addEventListener('wheel', e => {
                this.#mouseWheel = true;
                this.#mouseDelta[0] = e.deltaX;
                this.#mouseDelta[1] = e.deltaY;
                this.setUniform(UniformKeys.MOUSE_WHEEL, this.#mouseWheel);
                this.setUniform(UniformKeys.MOUSE_DELTA, this.#mouseDelta);
            }, { passive: true, signal });
            window.addEventListener('resize', this.#resizeCanvasToFitWindow, {
                signal,
                capture: false
            });
            document.addEventListener('fullscreenchange', e => {
                this.#fullscreen = !!document.fullscreenElement;
                if (!this.#fullscreen && !this.#fitWindow) {
                    this.#resizeCanvasToDefault();
                }
                if (!this.#fullscreen) {
                    this.fitWindow = this.#lastFitWindow;
                }
            }, listenerOptions);
        }

        // initializing internal uniforms
        this.setUniform(UniformKeys.TIME, this.#time);
        this.setUniform(UniformKeys.DELTA, this.#delta);
        this.setUniform(UniformKeys.EPOCH, this.#epoch);
        this.setUniform(UniformKeys.MOUSE_CLICK, this.#mouseClick);
        this.setUniform(UniformKeys.MOUSE_DOWN, this.#mouseDown);
        this.setUniform(UniformKeys.MOUSE_WHEEL, this.#mouseWheel);
        this.setUniform(UniformKeys.SCREEN, this.#screen, 'vec2f');
        this.setUniform(UniformKeys.MOUSE, this.#mouse, 'vec2f');
        this.setUniform(UniformKeys.MOUSE_DELTA, this.#mouseDelta, 'vec2f');
        this.setUniform('_mouse_normalized', [0, 0], 'vec2f');
    }

    #resizeCanvasToFitWindow = () => {
        this.#screenResized = true;
        if (this.#fitWindow) {
            const { offsetWidth, offsetHeight } = this.#canvas.parentNode;
            this.#canvas.width = offsetWidth;
            this.#canvas.height = offsetHeight;
            this.#setScreenSize();
        }
    }

    #resizeCanvasToDefault = () => {
        this.#screenResized = true;
        this.#canvas.width = this.#canvasWidth;
        this.#canvas.height = this.#canvasHeight;
        this.#setScreenSize();
    }

    #setScreenSize = () => {
        // assigning size here because both sizes must match for the full screen
        // this was not happening before the speed up refactor
        this.#canvas.width = this.#canvas.clientWidth;
        this.#canvas.height = this.#canvas.clientHeight;
        this.#screen[0] = this.#canvas.width;
        this.#screen[1] = this.#canvas.height;
        this.#uniforms.screen = this.#screen;

        this.#presentationSize = [
            this.#canvas.clientWidth,
            this.#canvas.clientHeight,
        ];

        this.#context.configure({
            label: '_context',
            device: this.#device,
            format: this.#presentationFormat,
            //size: this.#presentationSize,
            width: this.#presentationSize[0],
            height: this.#presentationSize[1],
            alphaMode: 'premultiplied',
            // Specify we want both RENDER_ATTACHMENT and COPY_SRC since we
            // will copy out of the swapchain texture.
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        });

        this.#renderPasses.forEach(renderPass => {
            renderPass.textureDepth = this.#createTextureDepth('_depthTexture');
        })

        // this is to solve an issue that requires the texture to be resized
        // if the screen dimensions change, this for a `setTexture2d` with
        // `copyCurrentTexture` parameter set to `true`.
        this.#textures2d.forEach(texture2d => {
            if (!texture2d.imageTexture && texture2d.texture) {
                this.#createTextureBindingToCopy(texture2d);
            }
        })

        this.#setRatios();
    }

    #computeRatioData() {
        // https://github.com/Absulit/points/blob/ca942574c8d72176d7ef5f4d738419aa54c555ab/src/core/defaultFunctions.js
        const ratio_from_x = this.#canvas.width / this.#canvas.height;
        const ratio_from_y = 1 / ratio_from_x; // this.#canvas.height / this.#canvas.width;

        const ratio_landscape = [ratio_from_x, 1];
        const ratio_portrait = [1, ratio_from_y];

        const is_landscape = this.#canvas.height < this.#canvas.width;

        const ratioData = {
            ratio_landscape,
            ratio_portrait,
            is_landscape
        };
        return ratioData;
    }

    /**
     * Updates the ratios array for the ratios uniform, based on the ScaleMode
     * @param {RenderPass} renderPass pass to get ScaleMode from to update
     * @param {*} ratioData {@link #computeRatioData }
     */
    #setRenderPassRatio(renderPass, ratioData) {
        const { scaleMode, index } = renderPass;
        const { ratio_landscape, ratio_portrait, is_landscape } = ratioData;
        let ratio = ratio_portrait;
        if (scaleMode === ScaleMode.FIT) {
            ratio = is_landscape ? ratio_landscape : ratio_portrait;
        } else if (scaleMode === ScaleMode.COVER) {
            ratio = is_landscape ? ratio_portrait : ratio_landscape;
        } else if (scaleMode === ScaleMode.HEIGHT) {
            ratio = ratio_landscape;
        }

        // to avoid creating new object, we just overwrite/copy the data.
        // meaning we use the same reference of #ratios
        const ratioIndex = index * (this.#ratios.length / this.#renderPasses.length); // since it's a vec4f
        this.#ratios[ratioIndex] = ratio[0];
        this.#ratios[ratioIndex + 1] = ratio[1];
    }

    /**
     * Calculates the ratio that the screen should have depending on the
     * `ScaleMode`
     */
    #setRatios() {
        if (!this.#renderPasses?.length) {
            return;
        }

        const ratioData = this.#computeRatioData();
        this.#renderPasses.forEach(renderPass =>
            this.#setRenderPassRatio(renderPass, ratioData)
        )

        this.#uniforms.ratios
            .setValue(this.#ratios);
    }

    #onScaleModeUpdated = e => {
        /** @type {RenderPass} */
        const renderPass = e.currentTarget;
        const ratioData = this.#computeRatioData();
        this.#setRenderPassRatio(renderPass, ratioData);
    }

    #onMouseMove = e => {
        // get position relative to canvas
        const rect = this.#canvas.getBoundingClientRect();
        this.#mouse[0] = e.clientX - rect.left;
        this.#mouse[1] = e.clientY - rect.top;
        // result.mouse = vec2(params.mouse.x / params.screen.x, params.mouse.y / params.screen.y);
        // result.mouse = result.mouse * vec2(1., -1.) - vec2(0., -1.); // flip and move up
        this.#mouseNormalized[0] = this.#mouse[0] / this.#screen[0];
        this.#mouseNormalized[1] = this.#mouse[1] / this.#screen[1];
        this.#mouseNormalized[1] = (this.#mouseNormalized[1] * - 1) - -1; // flip and move up

        const { mouse, _mouse_normalized } = this.#uniforms;
        mouse.value = this.#mouse;
        _mouse_normalized.value = this.#mouseNormalized;
    }

    /**
     * Sets a `param` (predefined struct already in all shaders)
     * as uniform to send to all shaders.
     * A Uniform is a value that can only be changed
     * from the outside (js side, not the wgsl side),
     * and unless changed it remains consistent.
     * @param {string} name name of the Param, you can invoke it later in shaders as `Params.[name]`
     * @param {Number|Boolean|Array<Number>} value Single number or a list of numbers. Boolean is converted to Number.
     * @param {string} type type as `f32` or a custom struct. Default `f32`.
     * @return {Uniform}
     *
     * @example
     * // js
     *  points.setUniform('color0', options.color0, 'vec3f');
     *  points.setUniform('color1', options.color1, 'vec3f');
     *  points.setUniform('scale', options.scale, 'f32');
     *
     * // wgsl string
     * let color0 = vec4(params.color0/255, 1.);
     * let color1 = vec4(params.color1/255, 1.);
     * let finalColor:vec4f = mix(color0, color1, params.scale);
     */
    setUniform(name, value, type = null) {
        const uniformToUpdate = this.#uniforms.find(name);

        if (!uniformToUpdate && this.#initialized) {
            console.error(`'${name}' uniform needs to be declared before the init() prior to call it in update().`);
        }
        if (uniformToUpdate && type) {
            // if name exists is an update
            this.#debug && console.warn(`setUniform(${name}, [${value}], ${type}) can't set the type of an already defined uniform.`);
        }
        if (uniformToUpdate) {
            uniformToUpdate.value = value;
            return uniformToUpdate;
        }

        const uniform = new Uniform({
            name,
            value,
            type
        })

        this.#uniforms.add(uniform);
        return uniform;
    }

    #setMeshUniform(name, value, type = null) {
        const uniformToUpdate = this.#nameExists(this.#meshUniforms, name);
        if (uniformToUpdate && type) {
            // if name exists is an update
            this.#debug && console.warn(`#setMeshUniform(${name}, [${value}], ${type}) can't set the type of an already defined uniform.`);
        }
        if (uniformToUpdate) {
            uniformToUpdate.value = value;
            return uniformToUpdate;
        }

        const uniform = new Uniform({
            name,
            value,
            type,
        });

        this.#meshUniforms.push(uniform);
        return uniform;
    }

    #setCameraUniform(name, value, type = null) {
        const uniformToUpdate = this.#nameExists(this.#cameraUniforms, name);
        if (uniformToUpdate && type) {
            // if name exists is an update
            // console.warn(`#setCameraUniform(${name}, [${value}], ${type}) can't set the type of an already defined uniform.`);
        }
        if (uniformToUpdate) {
            uniformToUpdate.value = value;
            return uniformToUpdate;
        }

        const uniform = new Uniform({
            name,
            value,
            type,
        });

        this.#cameraUniforms.push(uniform);
        return uniform;
    }

    /**
     * Updates a list of uniforms
     * @param {Array<{name:String, value:Number}>} arr object array of the type: `{name, value}`
     */
    updateUniforms(arr) {
        arr.forEach(uniform => {
            const variable = this.#uniforms[uniform.name];
            if (!variable) {
                throw '`updateUniform()` can\'t be called without first `setUniform()`.';
            }
            variable.value = uniform.value;
        })
    }

    /**
     * Create a WGSL `const` initialized from JS.
     * Useful to set a value you can't initialize in WGSL because you don't have
     * the value yet.
     * The constant will be ready to use on the WGSL shder string.
     * @param {String} name
     * @param {string|Number} value
     * @param {String} type
     * @returns {Object}
     *
     * @example
     *
     * // js side
     * points.setConstant('NUMPARTICLES', 64, 'f32')
     *
     * // wgsl string
     * // this should print `NUMPARTICLES` and be ready to use.
     * const NUMPARTICLES:f32 = 64; // this will be hidden to the developer
     *
     * // your code:
     * const particles = array<Particle, NUMPARTICLES>();
     */
    setConstant(name, value, type = null) {
        const constantToUpdate = this.#nameExists(this.#constants, name);

        if (constantToUpdate) {
            // if name exists is an update
            throw '`setConstant()` can\'t update a const after it has been set.';
        }

        const constant = new Constant({
            name,
            value,
            type,
        })

        this.#constants.add(constant);

        return constant;
    }

    /**
     * Creates a persistent memory buffer across every frame call. See [GPUBuffer](https://www.w3.org/TR/webgpu/#gpubuffer)
     * <br>
     * Meaning it can be updated in the shaders across the execution of every frame.
     * <br>
     * It can have almost any type, like `f32` or `vec2f` or even array<f32>.
     * <br>
     * It can also be initialized with data with the {@link Storage#setValue} method
     * @param {string} name Name that the Storage will have in the shader
     * @param {string} type Name of the struct already existing on the
     * @param {Uint8Array<ArrayBuffer>|Array<Number>|Number} value array with the data that must match the struct.
     * shader. This will be the type of the Storage.
     * @returns {Storage}
     *
     * @example
     * // js
     * points.setStorage('result', 'f32');
     *
     * // wgsl string
     * result[index]  = 128.;
     *
     * @example
     * // js
     * points.setStorage('colors', 'array<vec3f, 6>');
     *
     * // wgsl string
     * colors[index] = vec3f(248, 208, 146) / 255;
     *
     * @example
     * // add data from initialization
     * // js
     * points.setStorage('vertex_data', `array<vec4f, ${vertex_data.length}>`)
        .setValue(vertex_data.flat());
     */
    setStorage(name, type = null, value = null) {
        const storageToUpdate = this.#storages.find(name);

        if (storageToUpdate) {
            storageToUpdate.value = value;
            return storageToUpdate;
        }

        const storage = new Storage({
            name,
            value,
            type,
        });

        this.#storages.add(storage);

        return storage;
    }

    setStorageSwap(name, structName, read, shaderType = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE, arrayData = null) {
        const nameInput = `${name}Input`;
        const nameOutput = `${name}Output`;

        const storageInput = this.setStorage(nameInput, structName, true, shaderType, arrayData);
        const storageOutput = this.setStorage(nameOutput, structName, true, shaderType, arrayData);

        storageInput.pingPong = {
            swapTo: storageOutput,
        };
        storageInput.indexUpdated = false;
        storageOutput.pingPong = {
            swapTo: storageInput,
        };
        storageOutput.indexUpdated = false;

        this.#pingPongEnabled = true;
    }

    /**
     * @deprecated Since v0.8.0 use {@link setStorage}
     * Creates a persistent memory buffer across every frame call that can be updated.
     * See [GPUBuffer](https://www.w3.org/TR/webgpu/#gpubuffer)
     * <br>
     * Meaning it can be updated in the shaders across the execution of every frame.
     * <br>
     * It can have almost any type, like `f32` or `vec2f` or even array<f32>.
     * <br>
     * The difference with {@link Points#setStorage|setStorage} is that this can be initialized
     * with data.
     * @param {string} name Name that the Storage will have in the shader.
     * @param {Uint8Array<ArrayBuffer>|Array<Number>|Number} value array with the data that must match the struct.
     * @param {string} type Name of the struct already existing on the
     * shader. This will be the type of the Storage.
     * @param {boolean} readable if this is going to be used to read data back.
     * @param {GPUShaderStage} shaderStage this tells to what shader the storage is bound
     *
     * @example
     * // js examples/data1
     * const firstMatrix = [
     *     2, 4 , // 2 rows 4 columns
     *     1, 2, 3, 4,
     *     5, 6, 7, 8
     * ];
     * const secondMatrix = [
     *     4, 2, // 4 rows 2 columns
     *     1, 2,
     *     3, 4,
     *     5, 6,
     *     7, 8
     * ];
     *
     * // Matrix should exist as a struct in the wgsl shader
     * points.setStorageMap('firstMatrix', firstMatrix, 'Matrix');
     * points.setStorageMap('secondMatrix', secondMatrix, 'Matrix');
     * points.setStorage('resultMatrix', 'Matrix', true); // this reads data back
     *
     * // wgsl string
     * struct Matrix {
     *     size : vec2f,
     *     numbers: array<f32>,
     * }
     *
     * resultMatrix.size = vec2(firstMatrix.size.x, secondMatrix.size.y);
     */
    setStorageMap(name, value, type, readable = false, shaderStage = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE) {
        const storageToUpdate = this.#storages.find(name);

        if (!Array.isArray(value) && value.constructor !== Uint8Array) {
            value = new Uint8Array([value]);
        }

        if (storageToUpdate) {
            storageToUpdate.value = value;
            storageToUpdate.updated = true;
            return storageToUpdate;
        }

        // const storage = new Storage({
        //     updated: true,
        //     mapped: true,
        //     name,
        //     type,
        //     shaderStage,
        //     value,
        //     read,
        // });

        this.#storages[name] = value;
        const storage = this.#storages[name];
        storage.updated = true;
        storage.mapped = true;
        storage.type = type;
        storage.shaderStage = shaderStage;
        storage.readable = readable;
        return storage;
    }

    /**
     * To read data back from a `setStorage` with `readable` param `true`
     * @param {String} name name of the Storage to read data from
     * @warning If there's en error or warning here
     * `[Buffer "name"] used in submit while mapped.`
     * the update (or function that calls this method) needs an `await`
     * @returns {Float32Array} Array with the result
     */
    async readStorage(name) {
        const storageItem = this.#storages.find(name);
        let arrayBufferCopy = null;
        if (storageItem?.readable) {
            try {
                await storageItem.bufferRead.mapAsync(GPUMapMode.READ);
                const arrayBuffer = storageItem.bufferRead.getMappedRange();
                arrayBufferCopy = new Float32Array(arrayBuffer.slice(0));
                storageItem.bufferRead.unmap();
            } catch (error) {
                // if we switch projects mapasync fails
                // we ignore it
            }
        }
        return arrayBufferCopy;
    }

    /**
     * Layers of data made of `vec4f`.
     * This creates a storage array named `layers` of the size
     * of the screen in pixels;
     * @param {Number} numLayers
     * @param {GPUShaderStage} shaderStage
     *
     * @example
     * // js
     * points.setLayers(2);
     *
     * // wgsl string
     * var point = textureLoad(image, vec2<i32>(ix,iy), 0);
     * layers[0][pointIndex] = point;
     * layers[1][pointIndex] = point;
     */
    setLayers(numLayers, shaderStage) {
        // TODO: check what data to return
        // TODO: improve jsdoc because the array definition is confusing
        for (let layerIndex = 0; layerIndex < numLayers; layerIndex++) {
            this.#layers.shaderStage = shaderStage;
            this.#layers.push({
                name: `layer${layerIndex}`,
                size: this.#canvas.width * this.#canvas.height,
                structName: 'vec4f',
                structSize: 16,
                array: null,
                buffer: null
            });
        }
    }

    #nameExists(arrayOfObjects, name) {
        return arrayOfObjects.find(obj => obj.name === name);
    }

    /**
     * Creates a `sampler` to be sent to the shaders. Internally it will be a {@link GPUSampler}
     * @param {string} name Name of the `sampler` to be called in the shaders.
     * @param {GPUSamplerDescriptor} descriptor `Object` with properties that affect the image. See example below.
     * @returns {Object}
     *
     * @example
     * // js
     * const descriptor = {
     *  addressModeU: 'repeat',
     *  addressModeV: 'repeat',
     *  magFilter: 'nearest',
     *  minFilter: 'nearest',
     *  mipmapFilter: 'nearest',
     *  //maxAnisotropy: 10,
     * }
     *
     * points.setSampler('imageSampler', descriptor);
     *
     * // wgsl string
     * let value = texturePosition(image, imageSampler, position, in.uvr, true);
     */

    setSampler(name, descriptor, shaderStage) {
        if ('sampler' == name) {
            throw 'setSampler: `name` can not be sampler since is a WebGPU keyword.';
        }
        const exists = this.#nameExists(this.#samplers, name)
        if (exists) {
            this.#debug && console.warn(`setSampler: \`${name}\` already exists.`);
            return exists;
        }
        // Create a sampler with linear filtering for smooth interpolation.
        descriptor = descriptor || {
            addressModeU: 'clamp-to-edge',
            addressModeV: 'clamp-to-edge',
            magFilter: 'linear',
            minFilter: 'linear',
            mipmapFilter: 'linear',
            //maxAnisotropy: 10,
        };
        const sampler = {
            name: name,
            descriptor: descriptor,
            shaderStage: shaderStage,
            resource: null,
            internal: false
        };
        this.#samplers.push(sampler);
        return sampler;
    }

    /**
     * Creates a `texture_2d` in the shaders.<br>
     * Used to write data and then print to screen.<br>
     * It can also be used for write the current render pass (what you see on the screen)
     * to this texture, to be used in the next cycle of this render pass; meaning
     * you effectively have the previous frame data before printing the next one.
     *
     * @param {String} name Name to call the texture in the shaders.
     * @param {boolean} copyCurrentTexture If you want the fragment output to be copied here.
     * @param {GPUShaderStage} shaderStage To what {@link GPUShaderStage} you want to exclusively use this variable.
     * @param {Number} renderPassIndex If using `copyCurrentTexture`
     * this tells which RenderPass it should get the data from. If not set then it will grab the last pass.
     * @returns {Object}
     *
     * @example
     * // js
     * points.setTexture2d('feedbackTexture', true);
     *
     * // wgsl string
     * var rgba = textureSampleLevel(
     *     feedbackTexture, feedbackSampler,
     *     vec2f(f32(GlobalId.x), f32(GlobalId.y)),
     *     0.0
     * );
     *
     */
    setTexture2d(name, copyCurrentTexture, shaderStage, renderPassIndex) {
        const exists = this.#nameExists(this.#textures2d, name);
        if (exists) {
            this.#debug && console.warn(`setTexture2d: \`${name}\` already exists.`);
            return exists;
        }
        const texture2d = {
            name,
            copyCurrentTexture,
            shaderStage,
            texture: null,
            renderPassIndex,
            internal: false
        }
        this.#textures2d.push(texture2d);
        return texture2d;
    }

    /**
     * Creates a depth map from the selected `renderPassIndex`
     * @param {String} name
     * @param {GPUShaderStage} shaderStage
     * @param {Number} renderPassIndex
     * @returns {Object}
     */
    setTextureDepth2d(name, shaderStage, renderPassIndex) {
        const exists = this.#nameExists(this.#texturesDepth2d, name);
        if (exists) {
            this.#debug && console.warn(`setTextureDepth2d: \`${name}\` already exists.`);
            return exists;
        }
        renderPassIndex ||= 0;
        const textureDepth2d = {
            name,
            shaderStage,
            texture: null,
            renderPassIndex,
            internal: false,
        }
        this.#texturesDepth2d.push(textureDepth2d);
        return textureDepth2d;
    }

    copyTexture(nameTextureA, nameTextureB) {
        const texture2d_A = this.#nameExists(this.#textures2d, nameTextureA);
        const texture2d_B = this.#nameExists(this.#textures2d, nameTextureB);
        if (!(texture2d_A && texture2d_B)) {
            console.error('One of the textures does not exist.');
        }
        const a = texture2d_A.texture;
        const cubeTexture = this.#device.createTexture({
            label: '_cubeTexture',
            size: [a.width, a.height, 1],
            format: 'rgba8unorm',
            usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.COPY_DST |
                GPUTextureUsage.RENDER_ATTACHMENT,
        });
        texture2d_B.texture = cubeTexture;
        this.#texturesToCopy.push({ a, b: texture2d_B.texture });
    }

    /**
     * Loads an image as `texture_2d` and then it will be available to read
     * data from in the shaders.<br>
     * Supports web formats like JPG, PNG.
     * @param {string} name identifier it will have in the shaders
     * @param {string} path image address in a web server
     * @param {GPUShaderStage} shaderStage in what shader type it will exist only
     * @returns {Object}
     *
     * @example
     * // js
     * await points.setTextureImage('image', './../myimage.jpg');
     *
     * // wgsl string
     * let rgba = texturePosition(image, imageSampler, position, in.uvr, true);
     */
    async setTextureImage(name, path, shaderStage = null) {
        const texture2dToUpdate = this.#nameExists(this.#textures2d, name);
        const response = await fetch(path);
        const blob = await response.blob();
        const imageBitmap = await createImageBitmap(blob);
        if (texture2dToUpdate) {
            if (shaderStage) {
                throw '`setTextureImage()` the param `shaderStage` should not be updated after its creation.';
            }
            this.#textureUpdated = true;
            texture2dToUpdate.imageTexture.bitmap = imageBitmap;
            const { width, height } = imageBitmap;
            const cubeTexture = this.#createTextureForImage(width, height, 'setTextureImage');
            this.#device.queue.copyExternalImageToTexture(
                { source: imageBitmap },
                { texture: cubeTexture },
                [width, height]
            );
            texture2dToUpdate.texture = cubeTexture;
            return texture2dToUpdate;
        }
        const texture2d = {
            name: name,
            copyCurrentTexture: false,
            shaderStage: shaderStage,
            texture: null,
            renderPassIndex: null,
            imageTexture: {
                bitmap: imageBitmap
            },
            internal: false
        }
        this.#textures2d.push(texture2d);
        return texture2d;
    }


    async #setTextureElementImage(name, element, shaderStage = null) {
        const { offsetWidth: width, offsetHeight: height } = element;
        const texture2dToUpdate = this.#nameExists(this.#textures2d, name);
        if (shaderStage) {
            throw '`setTextureElementImage()` the param `shaderStage` should not be updated after its creation.';
        }
        // this.#textureUpdated = true;
        // // texture2dToUpdate.imageTexture.bitmap = imageBitmap;
        // console.log(this.#device);

        // const cubeTexture = this.#device.createTexture({
        //     label: '_cubeTexture setTextureElementImage',
        //     size: [width, height, 1],
        //     format: 'rgba8unorm',
        //     usage:
        //         GPUTextureUsage.TEXTURE_BINDING |
        //         GPUTextureUsage.COPY_SRC |
        //         GPUTextureUsage.COPY_DST |
        //         GPUTextureUsage.RENDER_ATTACHMENT,
        // });
        // this.#device.queue.copyElementImageToTexture(
        //     element,
        //     { texture: cubeTexture },
        //     // [width, height]
        // );
        // if (texture2dToUpdate) {
        //     texture2dToUpdate.texture = cubeTexture;
        //     return texture2dToUpdate
        // }
        const texture2d = {
            name: name,
            copyCurrentTexture: false,
            shaderStage: shaderStage,
            texture: null,
            renderPassIndex: null,
            imageTexture: null,
            element,
            internal: false
        }
        this.#textures2d.push(texture2d);
        return texture2d;
    }


    /**
     * Loads a `HTMLElement` as `texture_2d`. It will automatically interpret
     * the CSS associated with the element to render it.
     * `@font-family` needs to be explicitly described in the element's css.
     * This will only generate an image, so animations will not work.
     * @param {String} name identifier it will have in the shaders
     * @param {HTMLElement} element element loaded in the DOM or dynamically
     * @param {GPUShaderStage} shaderStage in what shader type it will exist only
     * @returns {Object}
     *
     * @example
     * // js
     * const element = document.getElementById('my_element')
     * await points.setTextureElement('image', element);
     *
     * // wgsl string
     * let color = texture(image, imageSampler, in.uvr, true);
     */
    async setTextureElement(name, element, shaderStage = null) {
        const hasHTMLInCanvas = typeof GPUQueue !== 'undefined' && 'copyElementImageToTexture' in GPUQueue.prototype;

        if (hasHTMLInCanvas) {
            this.#canvas.appendChild(element);
            return await this.#setTextureElementImage(name, element);
        }

        const styles = getCSS(element);
        const cssText = styles.map(style => style.cssText).join('\n');
        const path = await elToImage(element, cssText);
        return await this.setTextureImage(name, path, shaderStage);
    }

    /**
     * Loads a text string as a texture.<br>
     * Using an Atlas or a Spritesheet with UTF-16 chars (`path`) it will create a new texture
     * that contains only the `text` characters.<br>
     * Characters in the atlas `path` must be in order of the UTF-16 chars.<br>
     * It can have missing characters at the end or at the start, so the `offset` is added to take account for those chars.<br>
     * For example, `A` is 65, but if one character is removed before the letter `A`, then offset is `-1`
     * @param {String} name id of the wgsl variable in the shader
     * @param {String} text text you want to load as texture
     * @param {String} path atlas to grab characters from, image address in a web server
     * @param {{x: number, y: number}} size size of a individual character e.g.: `{x:10, y:20}`
     * @param {Number} offset how many characters back or forward it must move to start
     * @param {GPUShaderStage} shaderStage To what {@link GPUShaderStage} you want to exclusively use this variable.
     * @returns {Object}
     *
     * @example
     * // js
     * await points.setTextureString(
     *     'textImg',
     *     'Custom Text',
     *     './../img/inconsolata_regular_8x22.png',
     *     size,
     *     -32
     * );
     *
     * // wgsl string
     * let textColors = texture(textImg, imageSampler, in.uvr, true);
     *
     */
    async setTextureString(name, text, path, size, offset = 0, shaderStage = null) {
        const atlas = await loadImage(path);
        const textImg = strToImage(text, atlas, size, offset);
        return this.setTextureImage(name, textImg, shaderStage);
    }

    /**
     * Load images as texture_2d_array
     * @param {string} name id of the wgsl variable in the shader
     * @param {Array} paths image addresses in a web server
     * @param {GPUShaderStage} shaderStage
     */
    // TODO: verify if this can be updated after creation
    // TODO: return texture2dArray object
    async setTextureImageArray(name, paths, shaderStage) {
        if (this.#nameExists(this.#textures2dArray, name)) {
            // TODO: throw exception here
            return;
        }
        const imageBitmaps = [];
        for await (const path of paths) {
            const response = await fetch(path);
            const blob = await response.blob();
            imageBitmaps.push(await createImageBitmap(blob));
        }

        const texture2dArrayItem = {
            name: name,
            copyCurrentTexture: false,
            shaderStage: shaderStage,
            texture: null,
            imageTextures: {
                bitmaps: imageBitmaps
            },
            internal: false
        }

        this.#textures2dArray.push(texture2dArrayItem);
        return texture2dArrayItem;
    }

    /**
     * Loads a video as `texture_external`and then
     * it will be available to read data from in the shaders.
     * Supports web formats like mp4 and webm.
     * @param {string} name id of the wgsl variable in the shader
     * @param {string} path video address in a web server
     * @param {GPUShaderStage} shaderStage
     * @returns {Object}
     *
     * @example
     * // js
     * await points.setTextureVideo('video', './../myvideo.mp4');
     *
     * // wgsl string
     * let rgba = textureExternalPosition(video, imageSampler, position, in.uvr, true);
     */
    async setTextureVideo(name, path, shaderStage) {
        if (this.#nameExists(this.#texturesExternal, name)) {
            throw `setTextureVideo: ${name} already exists.`;
        }
        const video = document.createElement('video');
        video.loop = true;
        video.autoplay = true;
        video.muted = true;
        video.src = new URL(path, import.meta.url).toString();
        await video.play();
        const textureExternal = {
            name: name,
            shaderStage: shaderStage,
            video: video,
            internal: false
        };
        this.#texturesExternal.push(textureExternal);
        return textureExternal;
    }

    /**
     * Loads webcam as `texture_external`and then
     * it will be available to read data from in the shaders.
     * @param {String} name id of the wgsl variable in the shader
     * @param {{width:Number, height:Number}} size to crop the video. WebGPU might throw an error if size does not match.
     * @param {GPUShaderStage} shaderStage
     * @returns {Object}
     * @throws a WGSL error if the size doesn't match possible crop size
     * @example
     * // js
     * await points.setTextureWebcam('video');
     *
     * // wgsl string
     * et rgba = textureExternalPosition(video, imageSampler, position, in.uvr, true);
     */
    async setTextureWebcam(name, size = { width: 1080, height: 1080 }, shaderStage) {
        if (this.#nameExists(this.#texturesExternal, name)) {
            throw `setTextureWebcam: ${name} already exists.`;
        }
        const video = document.createElement('video');
        video.muted = true;
        if (navigator.mediaDevices.getUserMedia) {
            await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: size.width }, height: { ideal: size.height } } })
                .then(async stream => {
                    video.srcObject = stream;
                    await video.play();
                })
                .catch(err => { throw err });
        }
        const textureExternal = {
            name,
            shaderStage,
            video,
            size,
            internal: false
        };
        this.#texturesExternal.push(textureExternal);

        return await new Promise(resolve => resolve(textureExternal));
    }

    /**
     * Assigns an audio FrequencyData to a StorageMap.<br>
     * Calling setAudio creates a Storage with `name` in the wgsl shaders.<br>
     * From this storage you can read the audio data sent to the shader as numeric values.<br>
     * Values in `audio.data` are composed of integers on a scale from 0..255
     * @param {string} name name of the Storage and prefix of the length variable e.g. `[name]Length`.
     * @param {string} path audio file address in a web server
     * @param {Number} volume
     * @param {boolean} loop
     * @param {boolean} autoplay
     * @returns {HTMLAudioElement}
     * @example
     * // js
     * const audio = points.setAudio('audio', 'audiofile.ogg', volume, loop, autoplay);
     *
     * // wgsl
     * let audioX = audio.data[ u32(in.uvr.x * params.audioLength)] / 256;
     */
    setAudio(name, path, volume, loop, autoplay) {
        const audio = new Audio(path);
        audio.volume = volume;
        audio.autoplay = autoplay;
        audio.loop = loop;
        const { signal } = this.#abortController;
        const listenerOptions = {
            signal,
            capture: false
        }
        const sound = {
            name: name,
            path: path,
            audio: audio,
            analyser: null,
            data: null
        }
        // this.#audio.play();
        // audio
        const audioContext = new AudioContext();
        const resume = _ => { audioContext.resume() }
        if (audioContext.state === 'suspended') {
            document.body.addEventListener('touchend', resume, listenerOptions);
            document.body.addEventListener('click', resume, listenerOptions);
        }
        const source = audioContext.createMediaElementSource(audio);
        // // audioContext.createMediaStreamSource()
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 2048;
        source.connect(analyser);
        analyser.connect(audioContext.destination);
        const bufferLength = analyser.fftSize;//analyser.frequencyBinCount;
        // const bufferLength = analyser.frequencyBinCount;
        const data = new Uint8Array(bufferLength);
        // analyser.getByteTimeDomainData(data);
        analyser.getByteFrequencyData(data);
        // storage that will have the data on WGSL
        this.setStorage(name,
            // `array<f32, ${bufferLength}>`
            'Sound' // custom struct in defaultStructs.js
        ).setValue(data).stream = true;
        // uniform that will have the data length as a quick reference
        this.setUniform(`${name}Length`, analyser.frequencyBinCount);
        sound.analyser = analyser;
        sound.data = data;
        this.#sounds.push(sound);
        return audio;
    }


    // TODO: verify this method
    setTextureStorage2d(name, shaderStage) {
        if (this.#nameExists(this.#texturesStorage2d, name)) {
            throw `setTextureStorage2d: ${name} already exists.`
        }
        const texturesStorage2d = {
            name: name,
            shaderStage: shaderStage,
            texture: null,
            internal: false
        };
        this.#texturesStorage2d.push(texturesStorage2d);
        return texturesStorage2d;
    }

    /**
     * Special texture where data can be written to it in the Compute Shader and
     * read from in the Fragment Shader OR from a {@link RenderPass} to another.
     * If you use writeIndex and readIndex it will share data between `RenderPasse`s
     * Is a one way communication method.
     * Ideal to store data to it in the Compute Shader and later visualize it in
     * the Fragment Shader.
     * @param {string} writeName name of the variable in the compute shader
     * @param {string} readName name of the variable in the fragment shader
     * @param {number} writeIndex RenderPass allowed to write into `outputTex`
     * @param {number} readIndex RenderPass allowed to read from `computeTexture`
     * @param {Array<number, 2>} size dimensions of the texture, by default screen
     * size
     * @returns {Object}
     *
     * @example
     *
     * // js
     * points.setBindingTexture('outputTex', 'computeTexture');
     *
     * // wgsl string
     * //// compute
     * textureStore(outputTex, GlobalId.xy, rgba);
     * //// fragment
     * let value = texturePosition(computeTexture, imageSampler, position, uv, false);
     */
    setBindingTexture(writeName, readName, writeIndex, readIndex, size) {
        if ((Number.isInteger(writeIndex) && !Number.isInteger(readIndex)) || (!Number.isInteger(writeIndex) && Number.isInteger(readIndex))) {
            throw 'The parameters writeIndex and readIndex must both be declared.';
        }
        const usesRenderPass = Number.isInteger(writeIndex) && Number.isInteger(readIndex);
        // TODO: validate that names don't exist already
        const bindingTexture = {
            write: {
                name: writeName,
                shaderStage: GPUShaderStage.COMPUTE,
                renderPassIndex: writeIndex
            },
            read: {
                name: readName,
                shaderStage: GPUShaderStage.FRAGMENT,
                renderPassIndex: readIndex
            },
            texture: null,
            size: size,
            usesRenderPass,
            internal: false,
            name: `${writeName}::${readName}`
        }
        this.#bindingTextures.push(bindingTexture);
        return bindingTexture;
    }

    /**
     * Creates a Perspective camera with a given name to be used in the shaders.
     * The name is used as identifier in the shaders for the Projection and View matrices.
     *
     * The name will be inside the `camera` uniform and composed with the
     * projection and view identifiers: e.g.:
     * name: mycamera
     * uniform buffers:
     *  camera.mycamera_projection;
     *  camera.mycamera_view
     *
     * The camera must be called on the update method so the aspect is updated by default
     * with the canvas width and height.
     * @param {String} name camera name in the shader for the projection and view
     * @param {vec3f} position
     * @param {Number} fov field of view angle
     * @param {Number} near clipping near
     * @param {Number} far clipping far
     * @param {Number} aspect ratio of the camera, by default it choses the canvas aspect ratio
     *
     * @example
     * // js
     *  points.setCameraPerspective('camera', [0, 0, -5]);
     *
     * // wgsl string
     * let clip = camera.camera_projection * camera.camera_view * vec4f(world, 1.);
     */
    setCameraPerspective(name, position = [0, 0, -5], lookAt = [0, 0, 0], fov = 45, near = .1, far = 100, aspect = null) {
        const fov_radians = fov * (Math.PI / 180);
        const f = 1.0 / Math.tan(fov_radians / 2); // ≈ 2.414
        const nf = 1 / (near - far);
        aspect ??= this.#canvas.width / this.#canvas.height;

        const perspectiveMatrix = [
            f / aspect, 0, 0, 0,
            0, f, 0, 0,
            0, 0, (far + near) * nf, -1,
            0, 0, (2 * far * near) * nf, 0
        ]

        this.#setCameraUniform(
            `${name}_projection`,
            perspectiveMatrix,
            'mat4x4<f32>'
        );

        const up = [0, 1, 0];
        const ff = normalize(sub(lookAt, position));
        const r = normalize(cross(ff, up));
        const u = cross(r, ff);

        const viewMatrix = [
            r[0], u[0], -ff[0], 0,
            r[1], u[1], -ff[1], 0,
            r[2], u[2], -ff[2], 0,
            -dot(r, position), -dot(u, position), dot(ff, position), 1
        ]

        this.#setCameraUniform(`${name}_view`, viewMatrix, 'mat4x4<f32>');
    }

    /**
     * Creates an Orthographic camera with a given name to be used in the shaders.
     * The name is used as identifier in the shaders for the Projection matrix.
     *
     * The name will be inside the `camera` uniform and composed with the
     * projection identifier: e.g.:
     * name: mycamera
     * uniform buffer:
     *  camera.mycamera_projection;
     *
     * @param {String} name
     * @param {Number} left
     * @param {Number} right
     * @param {Number} top
     * @param {Number} bottom
     * @param {Number} near
     * @param {Number} far
     *
     * @example
     * // js
     * points.setCameraOrthographic('camera');
     *
     * // wgsl string
     * let clip = camera.camera_projection * vec4f(world, 0.0, 1.0);
     *
     */
    setCameraOrthographic(name, left = -1, right = 1, top = 1, bottom = -1, near = -1, far = 1, position = [0, 0, -5], lookAt = [0, 0, 0]) {
        // const aspect = canvas.width / canvas.height; // alternative to aspect in shader

        const lr = 1 / (right - left);
        const bt = 1 / (top - bottom);
        const nf = 1 / (near - far);

        const orthoMatrix = [
            2 * lr, 0, 0, 0,
            0, 2 * bt, 0, 0,
            0, 0, nf, 0,
            -(right + left) * lr,
            -(top + bottom) * bt,
            near * nf,
            1
        ];

        this.#setCameraUniform(`${name}_projection`, orthoMatrix, 'mat4x4<f32>');


        const up = [0, 1, 0];
        const ff = normalize(sub(lookAt, position));
        const r = normalize(cross(ff, up));
        const u = cross(r, ff);

        const viewMatrix = [
            r[0], u[0], -ff[0], 0,
            r[1], u[1], -ff[1], 0,
            r[2], u[2], -ff[2], 0,
            -dot(r, position), -dot(u, position), dot(ff, position), 1
        ]

        this.#setCameraUniform(`${name}_view`, viewMatrix, 'mat4x4<f32>');
    }

    /**
     * Listens for an event dispatched from WGSL code
     * @param {String} name Number that represents an event Id
     * @param {Function} callback function to be called when the event occurs
     *
     * @example
     * // js
     * // the event name will be reflected as a variable name in the shader
     * // and a data variable that starts with the name
     * points.addEventListener('click_event', data => {
     *     // response action in JS
     *      const [a, b, c, d] = data; // data will have 4 items by default
     *      console.log({a, b, c, d});
     * });
     *
     * // wgsl string
     *  if(params.mouseClick == 1.){
     *      // we update our event response data with something we need
     *      // on the js side
     *      // click_event.data has 4 items to fill
     *      click_event_data[0] = params.time;
     *      // Same name of the Event
     *      // we fire the event with a 1
     *      // it will be set to 0 in the next frame
     *      click_event.updated = 1;
     *  }
     *
     */
    addEventListener(name, callback) {
        const { COMPUTE, FRAGMENT } = GPUShaderStage;

        this.#events.set(this.#events_ids,
            {
                id: this.#events_ids,
                name,
                callback,
            }
        );
        ++this.#events_ids;
    }

    /**
     * @param {GPUShaderStage} shaderStage
     * @param {RenderPass} renderPass
     * @returns {String} string with bindings
     */
    #createDynamicGroupBindings(shaderStage, { index: renderPassIndex, internal }, groupId = 0) {
        if (!shaderStage) {
            throw '`GPUShaderStage` is required';
        }
        // const groupId = 0;
        let dynamicGroupBindings = '';
        let bindingIndex = 0;
        if (this.#uniforms.list.length) {
            dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var <uniform> params: Params;\n`;
            bindingIndex += 1;
        }
        this.#storages.list.forEach(storageItem => {
            const isInternal = internal === storageItem.internal;
            if (isInternal && (!storageItem.shaderStage || storageItem.shaderStage & shaderStage)) {
                const T = storageItem.type;

                // note:
                // shaderStage means: this is the current GPUShaderStage we are at
                // and storageItem.shaderStage is the stage required by the buffer in setStorage

                let accessMode = getStorageAccessMode(shaderType, storageItem.shaderType);
                accessMode = bindingModes[accessMode];

                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var <storage, ${accessMode}> ${storageItem.name}: ${T};\n`
                bindingIndex += 1;
            }
        });
        if (this.#layers.length) {
            if (!this.#layers.shaderStage || this.#layers.shaderStage & shaderStage) {
                let totalSize = 0;
                this.#layers.forEach(layerItem => totalSize += layerItem.size);
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var <storage, read_write> layers: array<array<vec4f, ${totalSize}>>;\n`
                bindingIndex += 1;
            }
        }
        this.#samplers.forEach(sampler => {
            const isInternal = internal === sampler.internal;
            if (isInternal && (!sampler.shaderStage || sampler.shaderStage & shaderStage)) {
                const T = sampler.descriptor.compare ? 'sampler_comparison' : 'sampler';
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${sampler.name}: ${T};\n`;
                bindingIndex += 1;
            }
        });
        this.#texturesStorage2d.forEach(texture => {
            const isInternal = internal === texture.internal;
            if (isInternal && (!texture.shaderStage || texture.shaderStage & shaderStage)) {
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${texture.name}: texture_storage_2d<rgba8unorm, write>;\n`;
                bindingIndex += 1;
            }
        });
        this.#textures2d.forEach(texture => {
            const isInternal = internal === texture.internal;
            if (isInternal && (!texture.shaderStage || texture.shaderStage & shaderStage)) {
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${texture.name}: texture_2d<f32>;\n`;
                bindingIndex += 1;
            }
        });
        this.#texturesDepth2d.forEach(texture => {
            const isInternal = internal === texture.internal;
            if (isInternal && (!texture.shaderStage || texture.shaderStage & shaderStage)) {
                if (texture.renderPassIndex !== renderPassIndex) {
                    dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${texture.name}: texture_depth_2d;\n`;
                    bindingIndex += 1;
                }
            }
        });
        this.#textures2dArray.forEach(texture => {
            const isInternal = internal === texture.internal;
            if (isInternal && (!texture.shaderStage || texture.shaderStage & shaderStage)) {
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${texture.name}: texture_2d_array<f32>;\n`;
                bindingIndex += 1;
            }
        });
        this.#texturesExternal.forEach(externalTexture => {
            const isInternal = internal === externalTexture.internal;
            if (isInternal && (!externalTexture.shaderStage || externalTexture.shaderStage & shaderStage)) {
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${externalTexture.name}: texture_external;\n`;
                bindingIndex += 1;
            }
        });
        this.#bindingTextures.forEach(bindingTexture => {
            const { usesRenderPass } = bindingTexture;
            if (usesRenderPass) {
                if (GPUShaderStage.VERTEX === shaderStage) { // to avoid binding texture in vertex
                    return;
                }
                if (renderPassIndex === bindingTexture.write.renderPassIndex) {
                    dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${bindingTexture.write.name}: texture_storage_2d<rgba8unorm, write>;\n`;
                    bindingIndex += 1;
                }
                if (renderPassIndex === bindingTexture.read.renderPassIndex) {
                    dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${bindingTexture.read.name}: texture_2d<f32>;\n`;
                    bindingIndex += 1;
                }

                return;
            }

            const isInternal = internal === bindingTexture.internal;
            if (isInternal && (bindingTexture.write.shaderStage & shaderStage)) {
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${bindingTexture.write.name}: texture_storage_2d<rgba8unorm, write>;\n`;
                bindingIndex += 1;
            }
            if (isInternal && (bindingTexture.read.shaderStage & shaderStage)) {
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${bindingTexture.read.name}: texture_2d<f32>;\n`;
                bindingIndex += 1;
            }

        });
        if (this.#meshUniforms.length) {
            dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var <uniform> mesh: Mesh;\n`;
            bindingIndex += 1;
        }
        if (this.#cameraUniforms.length) {
            dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var <uniform> camera: Camera;\n`;
            bindingIndex += 1;
        }
        return dynamicGroupBindings;
    }

    #createDynamicGroupBindingsUpdate(shaderStage, { index: renderPassIndex, internal }, groupId = 0) {
        if (!shaderStage) {
            throw '`GPUShaderStage` is required';
        }
        // const groupId = 0;
        let dynamicGroupBindings = '';
        let bindingIndex = 0;

        this.#texturesExternal.forEach(externalTexture => {
            const isInternal = internal === externalTexture.internal;
            if (isInternal && (!externalTexture.shaderStage || externalTexture.shaderStage & shaderStage)) {
                dynamicGroupBindings += /*wgsl*/`@group(${groupId}) @binding(${bindingIndex}) var ${externalTexture.name}: texture_external;\n`;
                bindingIndex += 1;
            }
        });

        return dynamicGroupBindings;

    }

    /**
     * Establishes the density of the base mesh, by default 1x1, meaning two triangles.
     * The final number of triangles is `numColumns` * `numRows` * `2` ( 2 being the triangles )
     * @param {Number} numColumns quads horizontally
     * @param {Number} numRows quads vertically
     *
     * @example
     * // js
     * points.setMeshDensity(20,20);
     *
     * // wgsl string
     * //// vertex shader
     * var modifiedPosition = position;
     * modifiedPosition.w = modifiedPosition.w + sin(f32(vertexIndex) * (params.time) * .01) * .1;
     *
     * return defaultVertexBody(modifiedPosition, color, uv);
     */
    setMeshDensity(numColumns, numRows) {
        if (numColumns == 0 || numRows == 0) {
            throw 'Parameters should be greater than 0';
        }
        this.#numColumns = numColumns;
        this.#numRows = numRows;
    }

    /**
     *
     * @param {RenderPass} renderPass
     * @param {Number} index
     */
    #compileRenderPass = (renderPass, index) => {
        let vertexShader = renderPass.vertexShader;
        let computeShader = renderPass.computeShader;
        let fragmentShader = renderPass.fragmentShader;
        let colorsVertWGSL = vertexShader;
        let colorsComputeWGSL = computeShader;
        let colorsFragWGSL = fragmentShader;
        let dynamicGroupBindingsVertex = '';
        let dynamicGroupBindingsCompute = '';
        let dynamicGroupBindingsFragment = '';
        let dynamicStructParams = '';
        let dynamicStructMesh = '';
        let dynamicStructCamera = '';
        this.#uniforms.list.forEach(u => {
            dynamicStructParams += /*wgsl*/`${u.name}:${u.type}, \n\t`;
        });
        if (this.#uniforms.list.length) {
            dynamicStructParams = /*wgsl*/`struct Params {\n\t${dynamicStructParams}\n}\n`;
        }
        this.#meshUniforms.forEach(u => {
            dynamicStructMesh += /*wgsl*/`${u.name}:${u.type}, \n\t`;
        });
        if (this.#meshUniforms.length) {
            dynamicStructMesh = /*wgsl*/`struct Mesh {\n\t${dynamicStructMesh}\n}\n`;
        }
        this.#cameraUniforms.forEach(u => {
            dynamicStructCamera += /*wgsl*/`${u.name}:${u.type}, \n\t`;
        });
        if (this.#cameraUniforms.length) {
            dynamicStructCamera = /*wgsl*/`struct Camera {\n\t${dynamicStructCamera}\n}\n`;
        }

        dynamicStructParams += dynamicStructMesh;
        dynamicStructParams += dynamicStructCamera;

        // start events: We add the events Storage. It will hold all the events
        let dynamicStructEvents = '';
        if (this.#events.size > 0) {

            let structSizeEvents = 0;
            for (const [key, event] of this.#events) {
                dynamicStructEvents += /*wgsl*/`${event.name}: Event, \n\t`;
                structSizeEvents += 20; //(4 + 4 * 4)
            }

            dynamicStructEvents = /*wgsl*/`struct Events {\n\t${dynamicStructEvents}\n}\n`;

            // this.#storages.add(new Storage({
            //     name: 'events',
            //     type: 'Events',
            //     readable: true,
            //     shaderStage: GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT,
            //     value: Array(structSizeEvents).fill(0)
            // }));

            // TODO: the add call produces an duplicate exception
            // code below to temporarily fix it
            this.#storages.events.setType('Events')
                .setReadable(true)
                .setShaderStage(GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT)
                .setValue(Array(structSizeEvents).fill(0))
        }
        // end events

        dynamicStructParams += /*wgsl*/`const RENDERPASSINDEX:u32 = ${index}u;\n`;

        const constantsVertex = this.#constants.stringOfNonOverrides(GPUShaderStage.VERTEX);
        const constantsCompute = this.#constants.stringOfNonOverrides(GPUShaderStage.COMPUTE);
        const constantsFragment = this.#constants.stringOfNonOverrides(GPUShaderStage.FRAGMENT);

        renderPass.index = index;
        renderPass.hasVertexShader && (dynamicGroupBindingsVertex += dynamicStructParams + constantsVertex);
        renderPass.hasComputeShader && (dynamicGroupBindingsCompute += dynamicStructParams + constantsCompute);
        renderPass.hasFragmentShader && (dynamicGroupBindingsFragment += dynamicStructParams + constantsFragment);

        renderPass.hasVertexShader && (dynamicGroupBindingsVertex += this.#createDynamicGroupBindings(GPUShaderStage.VERTEX, renderPass));
        renderPass.hasComputeShader && (dynamicGroupBindingsCompute += this.#createDynamicGroupBindings(GPUShaderStage.COMPUTE, renderPass));
        dynamicGroupBindingsFragment += this.#createDynamicGroupBindings(GPUShaderStage.FRAGMENT, renderPass, 1);

        // renderPass.hasVertexShader && (dynamicGroupBindingsVertex += this.#createDynamicGroupBindingsUpdate(GPUShaderStage.VERTEX, renderPass, 2));
        // renderPass.hasComputeShader && (dynamicGroupBindingsCompute += this.#createDynamicGroupBindingsUpdate(GPUShaderStage.COMPUTE, renderPass, 2));
        // dynamicGroupBindingsFragment += this.#createDynamicGroupBindingsUpdate(GPUShaderStage.FRAGMENT, renderPass, 2);

        this.#imports.forEach(i => {
            dynamicGroupBindingsVertex = i + dynamicGroupBindingsVertex;
            dynamicGroupBindingsCompute = i + dynamicGroupBindingsCompute;
            dynamicGroupBindingsFragment = i + dynamicGroupBindingsFragment;
        })

        renderPass.hasVertexShader && (colorsVertWGSL = dynamicGroupBindingsVertex + defaultStructs + dynamicStructEvents + defaultFunctions + colorsVertWGSL);
        renderPass.hasComputeShader && (colorsComputeWGSL = dynamicGroupBindingsCompute + defaultStructs + dynamicStructEvents + colorsComputeWGSL);
        renderPass.hasFragmentShader && (colorsFragWGSL = dynamicGroupBindingsFragment + defaultStructs + dynamicStructEvents + colorsFragWGSL);

        if (this.#debug) {
            console.groupCollapsed(`Render Pass ${index}: (${renderPass.name})`);
            console.groupCollapsed('VERTEX');
            console.log(colorsVertWGSL);
            console.groupEnd();
            if (renderPass.hasComputeShader) {
                console.groupCollapsed('COMPUTE');
                console.log(colorsComputeWGSL);
                console.groupEnd();
            }
            console.groupCollapsed('FRAGMENT');
            console.log(colorsFragWGSL);
            console.groupEnd();
            console.groupEnd();
        }

        renderPass.hasVertexShader && (renderPass.compiledShaders.vertex = colorsVertWGSL);
        renderPass.hasComputeShader && (renderPass.compiledShaders.compute = colorsComputeWGSL);
        renderPass.hasFragmentShader && (renderPass.compiledShaders.fragment = colorsFragWGSL);
    }
    #generateDataSize = () => {
        const allShaders = this.#renderPasses.map(renderPass => {
            const { vertex, compute, fragment } = renderPass.compiledShaders;
            return vertex + compute + fragment;
        }).join('\n');
        this.#dataSize = dataSize(allShaders);
        // since uniforms are in a sigle struct
        // this is only required for storage
        this.#storages.list.forEach(s => {
            if (!s.mapped) {
                if (isArray(s.type)) {
                    const { size } = getArrayTypeData(s.type, this.#dataSize);
                    s.size = size;
                } else {
                    const d = this.#dataSize.get(s.type) || typeSizes[s.type];
                    if (!d) {
                        throw `${s.type} has not been defined.`
                    }
                    s.size = d.bytes || d.size;
                }
            }
        });
    }
    /**
     * One time function call to initialize the shaders.
     * @param {Array<RenderPass>} renderPasses Collection of {@link RenderPass}, which contain Vertex, Compute and Fragment shaders.
     * @returns {Boolean} false | undefined
     *
     * @example
     * await points.init(renderPasses)
     */
    async init(renderPasses) {
        this.#renderPasses = renderPasses.concat(this.#postRenderPasses);

        // this uniform has to be initialized here because we need to know the size of #renderPasses
        this.#ratios = Array(this.#renderPasses.length * 4).fill(1); // it's a vec4 so it's size 4

        this.setUniform(UniformKeys.RATIOS, this.#ratios, `array<vec4f, ${this.#renderPasses.length}>`);

        this.#renderPasses.forEach(rp => rp.addEventListener(RenderPass.SCALE_MODE_UPDATED, this.#onScaleModeUpdated))
        //

        let hasComputeShaders = this.#renderPasses.some(renderPass => renderPass.hasComputeShader);
        if (!hasComputeShaders && this.#bindingTextures.length) {
            throw ' `setBindingTexture` requires at least one Compute Shader in a `RenderPass`'
        }

        if (!this.#adapter) {
            try {
                this.#adapter = await navigator.gpu.requestAdapter();
            } catch (err) {
                console.log(err);
            }
        }
        if (!this.#adapter) { return false; }
        if (!this.#device) {
            this.#device = await this.#adapter.requestDevice();
            this.#device.label = (new Date()).getMilliseconds();
        }

        this.#debug && console.log(this.#device.limits);

        this.#device.lost.then(info => console.log(info));
        if (this.#canvas !== null) this.#context = this.#canvas.getContext('webgpu');
        this.#presentationFormat ||= navigator.gpu.getPreferredCanvasFormat();
        if (this.#canvasId) {
            if (this.#fitWindow) {
                this.#resizeCanvasToFitWindow();
            } else {
                this.#resizeCanvasToDefault();
            }
        }

        // TODO: this should be inside RenderPass, to not call vertexArray outside
        this.#renderPasses.forEach((r, i) => {
            r.init?.(this);
            r.meshes.forEach(mesh => this.#setMeshUniform(mesh.name, mesh.id, 'f32'));

            this.createScreen(r);
            r.vertexBufferInfo = new VertexBufferInfo(r.vertexArray);
            r.vertexBuffer = this.#createAndMapBuffer(r.vertexArray, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST);

            this.#compileRenderPass(r, i);
        });

        this.#generateDataSize();
        this.#createBuffers();
        this.#createPipeline();

        this.#initialized = true;

        return true;
    }

    /**
     * Injects a render pass after all the render passes added by the user.
     * @param {RenderPass} renderPass
     * @param {Object} params
     */
    addRenderPass(renderPass, params) {
        if (this.renderPasses?.length) {
            throw '`addPostRenderPass` should be called prior `Points.init()`';
        }

        renderPass.params = params || {};

        const requiredNotFound = renderPass.required?.filter(i => !renderPass.params[i] && !Number.isInteger(renderPass.params[i]));

        if (requiredNotFound?.length) {
            const paramsRequired = requiredNotFound.join(', ');
            this.#debug && console.warn(`addRenderPass: (${renderPass.name}) parameters required: ${paramsRequired}`);
        }

        this.#postRenderPasses.push(renderPass);
        renderPass.init(this);
    }

    /**
     * Get the active list of {@link RenderPass}
     */
    get renderPasses() {
        return this.#renderPasses;
    }

    /**
     * Adds two triangles called points per number of columns and rows
     * @ignore
     */
    createScreen(renderPass) {
        if (renderPass.vertexArray.length !== 0) {
            return;
        }
        const hasVertexAndFragmentShader = this.#renderPasses.some(renderPass => renderPass.hasVertexAndFragmentShader)
        if (hasVertexAndFragmentShader) {
            let colors = [
                new RGBAColor(1, 0, 0),
                new RGBAColor(0, 1, 0),
                new RGBAColor(0, 0, 1),
                new RGBAColor(1, 1, 0),
            ];
            for (let xIndex = 0; xIndex < this.#numRows; xIndex++) {
                for (let yIndex = 0; yIndex < this.#numColumns; yIndex++) {
                    const coordinate = new Coordinate(xIndex * this.#canvas.clientWidth / this.#numColumns, yIndex * this.#canvas.clientHeight / this.#numRows, .3);
                    renderPass.addPoint(coordinate, this.#canvas.clientWidth / this.#numColumns, this.#canvas.clientHeight / this.#numRows, colors, this.#canvas);
                }
            }
        }
    }

    /**
     * @param {Float32Array} data
     * @param {GPUBufferUsageFlags} usage
     * @param {Boolean} mappedAtCreation
     * @param {Number} size
     * @returns {GPUBuffer} mapped buffer
     */
    #createAndMapBuffer(data, usage, mappedAtCreation = true, size = null) {
        // the size comes from dataSize
        // but in some cases size is null and we have to use byteLength
        // sometimes both arrive and we have to use the bigger one
        const buffer = this.#device.createBuffer({
            mappedAtCreation,
            size: Math.max(size || 0, data.byteLength),
            usage,
        });
        new Float32Array(buffer.getMappedRange()).set(data);
        buffer.unmap();
        return buffer;
    }

    /**
     * It creates with size, not with data, so it's empty
     * @param {Number} size numItems * instanceByteSize ;
     * @param {GPUBufferUsageFlags} usage
     * @returns {GPUBuffer} buffer
     */
    #createBuffer(size, usage) {
        return this.#device.createBuffer({ size, usage });
    }

    /**
     * To update a buffer instead of recreating it
     * @param {GPUBuffer} buffer
     * @param {Float32Array} values
     */
    #writeBuffer(buffer, values) {
        this.#device.queue.writeBuffer(
            buffer,
            0,
            values
        );
    }

    /**
     *
     * @param {Array<Uniform>} uniformsArray
     * @param {String} structName
     * @returns {{values:Float32Array, paramsDataSize:Object}}
     */
    #createUniformValues(uniformsArray, structName = 'Params') {
        const paramsDataSize = this.#dataSize.get(structName);
        const paddings = paramsDataSize.paddings;

        const typedValues = uniformsArray.map(u => {
            const v = u.serialize();

            if (v.value.constructor !== Array) {
                v.value = [v.value];
            }

            const padding = paddings[v.name] / 4;
            if (padding) {
                for (let i = 0; i < padding; i++) {
                    v.value.push(0);
                }
            }

            return v.value.map(val => ({ value: val, type: v.type }));

        }).flat(1);

        const writer = new ArrayBufferWriter(typedValues.length);
        typedValues.forEach(t => writer.set(t.value, t.type));

        return { values: writer.buffer, paramsDataSize };
    }

    #createParametersUniforms() {
        const { values, paramsDataSize } = this.#createUniformValues(this.#uniforms.list);
        this.#uniforms.list.buffer = this.#createAndMapBuffer(values, GPUBufferUsage.UNIFORM + GPUBufferUsage.COPY_DST, true, paramsDataSize.bytes);

        if (this.#meshUniforms.length) {
            const { values, paramsDataSize } = this.#createUniformValues(this.#meshUniforms);
            this.#meshUniforms.buffer = this.#createAndMapBuffer(values, GPUBufferUsage.UNIFORM + GPUBufferUsage.COPY_DST, true, paramsDataSize.bytes);
        }
        if (this.#cameraUniforms.length) {
            const { values, paramsDataSize } = this.#createUniformValues(this.#cameraUniforms);
            this.#cameraUniforms.buffer = this.#createAndMapBuffer(values, GPUBufferUsage.UNIFORM + GPUBufferUsage.COPY_DST, true, paramsDataSize.bytes);
        }
    }

    /**
     * Updates all uniforms (for the update function)
     */
    #writeParametersUniforms() {
        if (!this.#uniforms.list.buffer) {
            console.error('An attempt to create uniforms has been made but no setUniform has been called. Maybe an update was called before a setUniform.')
        }
        const { values } = this.#createUniformValues(this.#uniforms.list);
        this.#writeBuffer(this.#uniforms.list.buffer, values);

        if (this.#meshUniforms.length) {
            const { values } = this.#createUniformValues(this.#meshUniforms);
            this.#writeBuffer(this.#meshUniforms.buffer, values);
        }
        if (this.#cameraUniforms.length) {
            const { values } = this.#createUniformValues(this.#cameraUniforms);
            this.#writeBuffer(this.#cameraUniforms.buffer, values);
        }
    }

    /**
     * Updates all the storages (for the update function)
     */
    #writeStorages() {
        this.#storages.list.forEach(storageItem => {
            // since audio is something constant
            // the stream flag allows to keep this write open
            const { updated, stream, type } = storageItem;
            if (storageItem.mapped && (updated || stream)) {
                let value = storageItem.value;

                // this is only for the audio read which is `Uint8Array`
                if (value.constructor.name === 'Uint8Array') {
                    value = Array.from(value);
                }

                const writer = new ArrayBufferWriter(value.length || 1);
                writer.set(value, type)
                const values = writer.buffer;
                this.#writeBuffer(storageItem.buffer, values);
                if (!stream) {
                    storageItem.updated = false;
                }
            }
        });
    }

    /**
     * For each set of arrays with set* data, it creates their corresponding
     * buffer
     */
    #createBuffers() {
        //--------------------------------------------
        this.#createParametersUniforms();
        //--------------------------------------------
        this.#storages.list.forEach(storageItem => {
            let usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
            const { readable, name, size, mapped, value, type } = storageItem;
            if (readable) {
                const readSize = mapped ? value.length : size;

                storageItem.bufferRead = this.#device.createBuffer({
                    label: name,
                    size: readSize,
                    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
                });

                usage = usage | GPUBufferUsage.COPY_SRC;
            }

            if (mapped) {
                const writer = new ArrayBufferWriter(value.length || 1);
                writer.set(value, type)
                const values = writer.buffer;
                storageItem.buffer = this.#createAndMapBuffer(values, usage, true, size);
            } else {
                storageItem.buffer = this.#createBuffer(size, usage);
            }
            storageItem.buffer.label = name;
        });
        //--------------------------------------------
        if (this.#layers.length) {
            //let layerValues = [];
            let layersSize = 0;
            this.#layers.forEach(layerItem => {
                layersSize += layerItem.size * layerItem.structSize;
            });
            this.#layers.buffer = this.#createBuffer(layersSize, GPUBufferUsage.STORAGE);
        }
        //--------------------------------------------
        this.#samplers.forEach(sampler => sampler.resource = this.#device.createSampler(sampler.descriptor));
        //--------------------------------------------
        this.#texturesStorage2d.forEach(textureStorage2d => {
            textureStorage2d.texture = this.#device.createTexture({
                label: `_createBuffers, texturesStorage2d: ${textureStorage2d.name}`,
                size: this.#presentationSize,
                format: 'rgba8unorm',
                usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
            });
        });
        //--------------------------------------------
        this.#textures2d.forEach(texture2d => {
            if (texture2d.imageTexture) {
                const imageBitmap = texture2d.imageTexture.bitmap;
                const { width, height } = imageBitmap;
                const cubeTexture = this.#createTextureForImage(width, height, texture2d.name);
                this.#device.queue.copyExternalImageToTexture(
                    { source: imageBitmap },
                    { texture: cubeTexture },
                    [imageBitmap.width, imageBitmap.height]
                );
                texture2d.texture = cubeTexture;
                // } else if (texture2d.copyCurrentTexture) {
            } else if (texture2d.element) {
                const { element, name } = texture2d;
                const { offsetWidth: width, offsetHeight: height } = element;

                const cubeTexture = this.#createTextureForImage(width, height, name);

                this.#canvas.addEventListener('paint', e => {
                    if (e.changedElements.includes(element)) {
                        const { offsetWidth: width, offsetHeight: height } = element;

                        const cubeTexture = this.#createTextureForImage(width, height, name);

                        this.#device.queue.copyElementImageToTexture(
                            { source: element },
                            { destination: { texture: cubeTexture } },
                            [width, height]
                        );

                        const transform = this.#canvas.getElementTransform(element, new DOMMatrix());
                        element.style.transform = transform.toString();
                        texture2d.texture = cubeTexture;
                        this.#textureUpdated = true;
                    }

                })
                this.#canvas.requestPaint();
                texture2d.texture = cubeTexture;
                this.#textureUpdated = true;
            } else {
                this.#createTextureBindingToCopy(texture2d);
            }
        });
        //--------------------------------------------
        // this.#texturesDepth2d.forEach(texture2d => this.#createTextureDepth(texture2d));

        this.#texturesDepth2d.forEach(texture2d => {
            const renderPass = this.#renderPasses.find(renderPass => renderPass.index === texture2d.renderPassIndex)
            texture2d.texture = renderPass.textureDepth;
        });
        //--------------------------------------------
        this.#textures2dArray.forEach(texture2dArray => {
            if (texture2dArray.imageTextures) {
                let cubeTexture;
                const imageBitmaps = texture2dArray.imageTextures.bitmaps;
                cubeTexture = this.#device.createTexture({
                    label: `_createBuffers cubeTexture texture2dArray: ${texture2dArray.name}`,
                    size: [imageBitmaps[0].width, imageBitmaps[0].height, imageBitmaps.length],
                    format: 'rgba8unorm',
                    usage:
                        GPUTextureUsage.TEXTURE_BINDING |
                        GPUTextureUsage.COPY_DST |
                        GPUTextureUsage.RENDER_ATTACHMENT,
                });
                imageBitmaps.forEach((imageBitmap, i) => {
                    this.#device.queue.copyExternalImageToTexture(
                        { source: imageBitmap },
                        { texture: cubeTexture, origin: { x: 0, y: 0, z: i } },
                        [imageBitmap.width, imageBitmap.height, 1]
                    );
                })

                texture2dArray.texture = cubeTexture;
            } else {
                this.#createTextureBindingToCopy(texture2dArray);
            }
        });
        //--------------------------------------------
        this.#texturesExternal.forEach(externalTexture => {
            externalTexture.texture = this.#device.importExternalTexture({
                label: `_createBuffers, externalTexture: ${externalTexture.name}`,
                source: externalTexture.video
            });
        });
        //--------------------------------------------
        this.#bindingTextures.forEach(bindingTexture => {
            bindingTexture.texture = this.#device.createTexture({
                label: `_createBuffers, bindingTexture: ${bindingTexture.name}`,
                size: bindingTexture.size || this.#presentationSize,
                format: 'rgba8unorm',
                usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
            });
        });
    }

    #createTextureForImage(width, height, labelName = '') {
        return this.#device.createTexture({
            label: `_#createTextureForImage: ${labelName}`,
            size: [width, height, 1],
            format: 'rgba8unorm',
            usage:
                GPUTextureUsage.TEXTURE_BINDING |
                GPUTextureUsage.COPY_SRC |
                GPUTextureUsage.COPY_DST |
                GPUTextureUsage.RENDER_ATTACHMENT,
        });
    }

    #createTextureBindingToCopy(texture2d) {
        texture2d.texture = this.#device.createTexture({
            label: texture2d.name,
            size: this.#presentationSize,
            format: this.#presentationFormat, // if 'depth24plus' throws error
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });
    }

    #createTextureDepth(name) {
        return this.#device.createTexture({
            label: name,
            size: this.#presentationSize,
            format: 'depth32float',
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
    }

    #createTextureToSize(texture2d, width, height) {
        texture2d.texture = this.#device.createTexture({
            label: texture2d.name,
            size: [width, height],
            format: this.#presentationFormat, // if 'depth24plus' throws error
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });
    }

    #createPipeline() {
        const constantsCompute = this.#constants.listOfOverrides(GPUShaderStage.COMPUTE);
        const constantsVertex = this.#constants.listOfOverrides(GPUShaderStage.VERTEX);
        const constantsFragment = this.#constants.listOfOverrides(GPUShaderStage.FRAGMENT);

        this.#renderPasses.forEach(renderPass => {
            if (renderPass.hasComputeShader) {
                this.#createBindGroup(renderPass, GPUShaderStage.COMPUTE);
                renderPass.computePipeline = this.#device.createComputePipeline({
                    layout: this.#device.createPipelineLayout({
                        bindGroupLayouts: [renderPass.bindGroupLayoutCompute]
                    }),
                    label: `_createPipeline() - ${renderPass.index}`,
                    compute: {
                        module: this.#device.createShaderModule({
                            code: renderPass.compiledShaders.compute
                        }),
                        entryPoint: 'main',
                        constants: constantsCompute,
                    }
                });
            }

            //--------------------------------------

            if (renderPass.hasVertexAndFragmentShader) {
                this.#createBindGroup(renderPass, GPUShaderStage.VERTEX);
                this.#createBindGroup(renderPass, GPUShaderStage.FRAGMENT);
                let depthStencil = undefined;
                if (renderPass.depthWriteEnabled) {
                    depthStencil = {
                        depthWriteEnabled: renderPass.depthWriteEnabled,
                        depthCompare: 'less',
                        format: 'depth32float',
                    }
                }
                renderPass.renderPipeline = this.#device.createRenderPipeline({
                    label: `render pipeline: renderPass ${renderPass.index} (${renderPass.name})`,
                    // layout: 'auto',
                    layout: this.#device.createPipelineLayout({
                        bindGroupLayouts: [renderPass.bindGroupLayoutVertex, renderPass.bindGroupLayoutFragment]
                    }),
                    //primitive: { topology: 'triangle-strip' },
                    primitive: { topology: renderPass.topology, cullMode: renderPass.cullMode, frontFace: renderPass.frontFace },
                    depthStencil,
                    vertex: {
                        module: this.#device.createShaderModule({
                            code: renderPass.compiledShaders.vertex,
                        }),
                        entryPoint: 'main', // shader function name
                        buffers: [
                            {
                                arrayStride: renderPass.vertexBufferInfo.vertexSize,
                                attributes: [
                                    {
                                        // position
                                        shaderLocation: 0,
                                        offset: renderPass.vertexBufferInfo.vertexOffset,
                                        format: 'float32x4',
                                    },
                                    {
                                        // colors
                                        shaderLocation: 1,
                                        offset: renderPass.vertexBufferInfo.colorOffset,
                                        format: 'float32x4',
                                    },
                                    {
                                        // uv
                                        shaderLocation: 2,
                                        offset: renderPass.vertexBufferInfo.uvOffset,
                                        format: 'float32x2',
                                    },
                                    {
                                        // normals
                                        shaderLocation: 3,
                                        offset: renderPass.vertexBufferInfo.normalOffset,
                                        format: 'float32x3',
                                    },
                                    {
                                        // id -> meshCounter
                                        shaderLocation: 4,
                                        offset: renderPass.vertexBufferInfo.idOffset,
                                        format: 'float32',
                                    },
                                    {
                                        // barycentrics
                                        shaderLocation: 5,
                                        offset: renderPass.vertexBufferInfo.barycentricsOffset,
                                        format: 'float32x3',
                                    },
                                    {
                                        // joint
                                        shaderLocation: 6,
                                        offset: renderPass.vertexBufferInfo.jointOffset,
                                        format: 'uint32x4',
                                    },
                                    {
                                        // weight
                                        shaderLocation: 7,
                                        offset: renderPass.vertexBufferInfo.weightOffset,
                                        format: 'float32x4',
                                    },
                                ],
                            },
                        ],
                        constants: constantsVertex,
                    },
                    fragment: {
                        module: this.#device.createShaderModule({
                            code: renderPass.compiledShaders.fragment,
                        }),
                        entryPoint: 'main', // shader function name
                        targets: [
                            {
                                format: this.#presentationFormat,
                                blend: {
                                    alpha: {
                                        srcFactor: 'src-alpha',
                                        dstFactor: 'one-minus-src-alpha',
                                        operation: 'add'
                                    },
                                    color: {
                                        srcFactor: 'src-alpha',
                                        dstFactor: 'one-minus-src-alpha',
                                        operation: 'add'
                                    },
                                },
                                writeMask: GPUColorWrite.ALL,
                            },
                        ],
                        constants: constantsFragment,
                    },
                });
            }
        });
    }
    /**
     * Creates the entries for the pipeline
     * @returns an array with the entries
     */
    #createEntries(shaderStage, { index: renderPassIndex, internal }) {
        let entries = [];
        let bindingIndex = 0;
        if (this.#uniforms.list.length) {
            // TODO: 1262
            // if you remove this there's an error that I think is not explained right
            // it talks about a storage in index 1 but it was actually the 0
            // and so is to this uniform you have to change the visibility
            // not remove the type and leaving it empty as it seems you have to do here:
            // https://gpuweb.github.io/gpuweb/#bindgroup-examples
            // originally:
            // if (entry.buffer?.type === 'uniform') {
            //     entry.visibility = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT
            // }
            // the call is split here and at the end of the method with the foreach |= assignment
            // const visibility = shaderStage === GPUShaderStage.FRAGMENT ? GPUShaderStage.VERTEX : null;
            entries.push(
                {
                    binding: bindingIndex++,
                    resource: {
                        label: 'uniform',
                        buffer: this.#uniforms.list.buffer
                    },
                    buffer: {
                        type: 'uniform'
                    },
                    // visibility
                }
            );
        }
        this.#storages.list.forEach(storageItem => {
            const isInternal = internal === storageItem.internal;
            if (isInternal && (!storageItem.shaderStage || storageItem.shaderStage & shaderStage)) {

                let type = getStorageAccessMode(shaderStage, storageItem.shaderStage);
                type = entriesModes[type];

                const entry = {
                    binding: bindingIndex++,
                    resource: {
                        label: 'storage',
                        buffer: storageItem.buffer
                    },
                    buffer: {
                        type
                    },
                    // visibility
                }
                this.#pingPongEnabled && (storageItem.entry = entry);
                entries.push(entry);
            }
        });
        if (this.#pingPongEnabled) {
            this.#storages.list.forEach(storageItem => {
                if (storageItem.pingPong && !storageItem.indexUpdated && !storageItem.pingPong.swapTo.indexUpdated) {
                    [storageItem.pingPong.swapTo.entry.binding, storageItem.entry.binding] =
                        [storageItem.entry.binding, storageItem.pingPong.swapTo.entry.binding];
                    storageItem.indexUpdated = true;
                }
            })
            this.#storages.list.forEach(storageItem => storageItem.indexUpdated = false); // TODO remove this for something better
        }
        //--
        if (this.#layers.length) {
            if (!this.#layers.shaderStage || this.#layers.shaderStage & shaderStage) {
                entries.push(
                    {
                        binding: bindingIndex++,
                        resource: {
                            label: 'layer',
                            buffer: this.#layers.buffer
                        },
                        buffer: {
                            type: 'storage'
                        }
                    }
                );
            }
        }
        this.#samplers.forEach(sampler => {
            const isInternal = internal === sampler.internal;
            if (isInternal && (!sampler.shaderStage || sampler.shaderStage & shaderStage)) {
                entries.push(
                    {
                        binding: bindingIndex++,
                        resource: sampler.resource,
                        sampler: {
                            type: sampler.descriptor.compare ? 'comparison' : 'filtering'
                        }
                    }
                );
            }
        });
        this.#texturesStorage2d.forEach(textureStorage2d => {
            const isInternal = internal === textureStorage2d.internal;
            if (isInternal && (!textureStorage2d.shaderStage || textureStorage2d.shaderStage & shaderStage)) {
                entries.push(
                    {
                        label: 'texture storage 2d',
                        binding: bindingIndex++,
                        resource: textureStorage2d.texture.createView(),
                        storageTexture: {
                            type: 'write-only'
                        }
                    }
                );
            }
        });
        this.#textures2d.forEach(texture2d => {
            const isInternal = internal === texture2d.internal;
            if (isInternal && (!texture2d.shaderStage || texture2d.shaderStage & shaderStage)) {
                entries.push(
                    {
                        label: 'texture 2d',
                        binding: bindingIndex++,
                        resource: texture2d.texture.createView(),
                        texture: {
                            type: 'float'
                        }
                    }
                );
            }
        });
        this.#texturesDepth2d.forEach(texture2d => {
            if (texture2d.renderPassIndex !== renderPassIndex) {
                const isInternal = internal === texture2d.internal;
                if (isInternal && (!texture2d.shaderStage || texture2d.shaderStage & shaderStage)) {
                    const renderPass = this.#renderPasses.find(renderPass => renderPass.index === texture2d.renderPassIndex)
                    texture2d.texture = renderPass.textureDepth;
                    entries.push(
                        {
                            label: 'texture depth 2d',
                            binding: bindingIndex++,
                            resource: texture2d.texture.createView(),
                            texture: {
                                sampleType: 'depth',
                                viewDimension: '2d',
                                multisampled: false,
                            }
                        }
                    );
                }
            }
        });
        this.#textures2dArray.forEach(texture2dArray => {
            const isInternal = internal === texture2dArray.internal;
            if (isInternal && (!texture2dArray.shaderStage || texture2dArray.shaderStage & shaderStage)) {
                entries.push(
                    {
                        label: 'texture 2d array',
                        binding: bindingIndex++,
                        resource: texture2dArray.texture.createView({
                            dimension: '2d-array',
                            baseArrayLayer: 0,
                            arrayLayerCount: texture2dArray.imageTextures.bitmaps.length
                        }),
                        texture: {
                            type: 'float',
                            viewDimension: '2d-array'
                        }
                    }
                );
            }
        });
        this.#texturesExternal.forEach(externalTexture => {
            const isInternal = internal === externalTexture.internal;
            if (isInternal && (!externalTexture.shaderStage || externalTexture.shaderStage & shaderStage)) {
                entries.push(
                    {
                        label: 'external texture',
                        binding: bindingIndex++,
                        resource: externalTexture.texture,
                        externalTexture: {
                            // type: 'write-only'
                        }
                    }
                );
            }
        });
        // TODO: repeated entry blocks
        this.#bindingTextures.forEach(bindingTexture => {
            const { usesRenderPass } = bindingTexture;
            if (usesRenderPass) {
                if (GPUShaderStage.VERTEX === shaderStage) { // to avoid binding texture in vertex
                    return;
                }
                if (bindingTexture.read.renderPassIndex === renderPassIndex) {
                    entries.push(
                        {
                            label: `binding texture 2: name: ${bindingTexture.read.name}`,
                            binding: bindingIndex++,
                            resource: bindingTexture.texture.createView(),
                            texture: {
                                type: 'float'
                            }
                        }
                    );
                }
                if (bindingTexture.write.renderPassIndex === renderPassIndex) {
                    entries.push(
                        {
                            label: `binding texture: name: ${bindingTexture.write.name}`,
                            binding: bindingIndex++,
                            resource: bindingTexture.texture.createView(),
                            storageTexture: {
                                type: 'write-only',
                                format: 'rgba8unorm'
                            }
                        }
                    );
                }
                return;
            }

            const isInternal = internal === bindingTexture.internal;
            if (isInternal && (bindingTexture.read.shaderStage & shaderStage)) {
                entries.push(
                    {
                        label: `binding texture 2: name: ${bindingTexture.read.name}`,
                        binding: bindingIndex++,
                        resource: bindingTexture.texture.createView(),
                        texture: {
                            type: 'float'
                        }
                    }
                );
            }

            if (isInternal && (bindingTexture.write.shaderStage & shaderStage)) {
                entries.push(
                    {
                        label: `binding texture: name: ${bindingTexture.write.name}`,
                        binding: bindingIndex++,
                        resource: bindingTexture.texture.createView(),
                        storageTexture: {
                            type: 'write-only',
                            format: 'rgba8unorm'
                        }
                    }
                );
            }
        });
        if (this.#meshUniforms.length) {
            entries.push(
                {
                    binding: bindingIndex++,
                    resource: {
                        label: 'uniform',
                        buffer: this.#meshUniforms.buffer
                    },
                    buffer: {
                        type: 'uniform'
                    },
                    // visibility
                }
            );
        }
        if (this.#cameraUniforms.length) {
            entries.push(
                {
                    binding: bindingIndex++,
                    resource: {
                        label: 'uniform',
                        buffer: this.#cameraUniforms.buffer
                    },
                    buffer: {
                        type: 'uniform'
                    },
                    // visibility
                }
            );
        }

        entries.forEach(entry => entry.visibility = shaderStage);
        // console.log(entries);debugger

        return entries;
    }

    #createEntriesUpdate(shaderStage, { index: renderPassIndex, internal }) {
        let entries = [];
        let bindingIndex = 0;
        this.#texturesExternal.forEach(externalTexture => {
            const isInternal = internal === externalTexture.internal;
            if (isInternal && (!externalTexture.shaderStage || externalTexture.shaderStage & shaderStage)) {
                entries.push(
                    {
                        label: 'external texture',
                        binding: bindingIndex++,
                        resource: externalTexture.texture,
                        externalTexture: {
                            // type: 'write-only'
                        }
                    }
                );
            }
        });
        entries.forEach(entry => entry.visibility = shaderStage);

        return entries;
    }

    /**
     * This was originally 3 methods, one per GPUShaderStage.
     * This might seem a bit more complicated but I wanted to have everything
     * in a single method to avoid duplication and possible bifurcations without
     * me knowing.
     * @param {RenderPass} renderPass
     * @param {GPUShaderStage} shaderStage
     */
    // maybe pass a SWAP param, and if entries has a pingpong then swap
    // or if it has SWAP/Pingpong param then create two entries
    #createBindGroup(renderPass, shaderStage) {
        const hasComputeShader = (shaderStage === GPUShaderStage.COMPUTE) && renderPass.hasComputeShader;
        const hasVertexShader = (shaderStage === GPUShaderStage.VERTEX) && renderPass.hasVertexShader;
        const hasFragmentShader = (shaderStage === GPUShaderStage.FRAGMENT) && renderPass.hasFragmentShader;

        const entries = this.#createEntries(shaderStage, renderPass);
        let entriesSwap = null;
        if (this.#pingPongEnabled) {
            entriesSwap = this.#createEntries(shaderStage, renderPass);
        }
        console.log(entriesSwap);

        if (entries.length) {
            const bindGroupLayout = this.#device.createBindGroupLayout({ entries });
            const bindGroup = this.#device.createBindGroup({
                label: `_createBindGroup a ${shaderStage} - ${renderPass.name}`,
                layout: bindGroupLayout,
                entries
            });

            let bindGroupSwap = null;
            if (entriesSwap) {
                bindGroupSwap = this.#device.createBindGroup({
                    label: `_createBindGroup a ${shaderType} - ${renderPass.name}`,
                    layout: bindGroupLayout,
                    entries: entriesSwap
                });
            }

            if (hasComputeShader) {
                renderPass.bindGroupLayoutCompute = bindGroupLayout;
                renderPass.computeBindGroup = bindGroup;
                renderPass.computeBindGroupSwap = bindGroupSwap;
            }
            if (hasVertexShader) {
                renderPass.bindGroupLayoutVertex = bindGroupLayout;
                renderPass.vertexBindGroup = bindGroup;
                renderPass.vertexBindGroupSwap = bindGroupSwap;
            }
            if (hasFragmentShader) {
                renderPass.bindGroupLayoutFragment = bindGroupLayout;
                renderPass.fragmentBindGroup = bindGroup;
                renderPass.fragmentBindGroupSwap = bindGroupSwap;
            }

            // const entriesUpdate = this.#createEntriesUpdate(shaderStage, renderPass);
            // const bindGroup2 = this.#device.createBindGroup({
            //     label: `_createBindGroup b ${shaderStage} - ${renderPass.name}`,
            //     layout: bindGroupLayout,
            //     entries: entriesUpdate
            // });
            // renderPass.updateBindgroup = bindGroup2
        }

    }

    /**
     * This is a slimmed down version of {@link #createBindGroup}.
     * We don't create the bindGroupLayout since it already exists.
     * We do update the entries. We have to update them because of
     * changing textures like videos.
     * TODO: this can be optimized even further by setting a flag to
     * NOT CALL the createBindGroup if the texture (video/other)
     * is not being updated at all. I have to make the createBindGroup call
     * only if the texture is updated.
     * @param {RenderPass} renderPass
     * @param {GPUShaderStage} shaderStage
     */
    #passBindGroup(renderPass, shaderStage) {
        const hasComputeShader = (shaderStage === GPUShaderStage.COMPUTE) && renderPass.hasComputeShader;
        const hasVertexShader = (shaderStage === GPUShaderStage.VERTEX) && renderPass.hasVertexShader;
        const hasFragmentShader = (shaderStage === GPUShaderStage.FRAGMENT) && renderPass.hasFragmentShader;

        const entries = this.#createEntries(shaderStage, renderPass);
        let entriesSwap = null;
        if (this.#pingPongEnabled) {
            entriesSwap = this.#createEntries(shaderStage, renderPass);
        }

        if (entries.length) {
            let bindGroupLayout = null;

            if (hasComputeShader) {
                bindGroupLayout = renderPass.bindGroupLayoutCompute;
            }
            if (hasVertexShader) {
                bindGroupLayout = renderPass.bindGroupLayoutVertex;
            }
            if (hasFragmentShader) {
                bindGroupLayout = renderPass.bindGroupLayoutFragment;
            }

            const bindGroup = this.#device.createBindGroup({
                label: `_passBindGroup 0`,
                layout: bindGroupLayout,
                entries
            });

            let bindGroupSwap = null;
            if (entriesSwap) {
                bindGroupSwap = this.#device.createBindGroup({
                    label: `_createBindGroup a ${shaderType} - ${renderPass.name}`,
                    layout: bindGroupLayout,
                    entries: entriesSwap
                });
            }


            if (hasComputeShader) {
                renderPass.computeBindGroup = bindGroup;
                renderPass.computeBindGroupSwap = bindGroupSwap;
            }
            if (hasVertexShader) {
                renderPass.vertexBindGroup = bindGroup;
                renderPass.vertexBindGroupSwap = bindGroupSwap;
            }
            if (hasFragmentShader) {
                renderPass.fragmentBindGroup = bindGroup;
                renderPass.fragmentBindGroupSwap = bindGroupSwap;
            }


            // const entriesUpdate = this.#createEntriesUpdate(shaderStage, renderPass);
            // if (entriesUpdate.length) {
            //     const bindGroup = this.#device.createBindGroup({
            //         label: `passBindGroup ${shaderStage} - ${renderPass.name}`,
            //         layout: bindGroupLayout,
            //         entries: entriesUpdate
            //     });
            //     renderPass.updateBindgroup = bindGroup
            // }


        }
    }

    #animationFrame = async () => {
        // the updateCallback might not exist yet, so even with a
        // animationFrameId ready we have to stop it
        if (!this.#updateCallback) {
            cancelAnimationFrame(this.#animationFrameId);
            return;
        }

        this.#updateCallback(this.#time, this.#delta);
        await this.#frame();
        this.#animationFrameId = requestAnimationFrame(this.#animationFrame);
    }



    /**
     * Method executed on each {@link https://developer.mozilla.org/en-US/docs/Web/API/window/requestAnimationFrame | requestAnimationFrame}.
     * Here's where all the calls to update data will be executed.
     * @param {function(time:Number, deltaTime:number)} updateCallback method called on each frame update.
     * Here you will update uniforms, storage and general variables.
     * You will also have the `time` and `deltaTime` values used inside the library
     * to create animations. These are the same internal values in `params.time`
     * and `params.deltaTime`.
     * @example
     * points.setUniform('myvar', 3);
     * await points.init(renderPasses);
     * points.update(update);
     *
     * function update(time, timeDelta) {
     *     // update uniforms and other animation variables
     *     points.setUniform('myvar', 3); // already existing uniform to update
     * }
     */
    update(updateCallback) {
        this.#updateCallback = updateCallback;
        // if updateCallback is null the user removed it
        if (!this.#updateCallback) {
            cancelAnimationFrame(this.#animationFrameId);
            return;
        }
        this.#animationFrameId = requestAnimationFrame(this.#animationFrame);
    }

    /**
     * This is what is actually executed on each #animationFrame after the
     * #updateCallback (user function) method
     * Here are all the internal updates like uniforms and variables and actual
     * execution of the pipeline and actual execution of the encoder.
     */
    async #frame() {
        // if updateCallback is null the user removed it
        if (!this.#updateCallback) {
            cancelAnimationFrame(this.#animationFrameId);
            return;
        }
        if (!this.#canvas || !this.#device) return;
        //--------------------------------------------
        this.#delta = this.#clock.getDelta();
        this.#time = this.#clock.time;
        this.#epoch = +new Date() / 1000;

        const { delta, time, epoch } = this.#uniforms;
        delta.value = this.#delta;
        time.value = this.#time;
        epoch.value = this.#epoch;
        //--------------------------------------------
        this.#writeParametersUniforms();
        this.#writeStorages();
        // AUDIO
        // this.#analyser.getByteTimeDomainData(this.#dataArray);
        this.#sounds.forEach(sound => sound.analyser?.getByteFrequencyData(sound.data));
        // END AUDIO
        this.#texturesExternal.forEach(externalTexture => {
            externalTexture.texture = this.#device.importExternalTexture({
                label: `update, externalTexture: ${externalTexture.name}`,
                source: externalTexture.video
            });
            if ('requestVideoFrameCallback' in externalTexture.video) {
                externalTexture.video.requestVideoFrameCallback(_ => { });
            }
        });

        /**
         * @type {GPUCommandEncoder}
         */
        const commandEncoder = this.#device.createCommandEncoder();

        // ---------------------
        const swapChainTexture = this.#context.getCurrentTexture();

        this.#renderPasses.forEach(renderPass => {
            if (!renderPass.enabled) {
                return; // continue
            }

            let updateBundleClear = false;
            this.#storages.list.filter(s => s.clear).forEach(s => {
                const { offset, size } = s.clearData || {};
                commandEncoder.clearBuffer(s.buffer, offset, size);
                s.clear = false;
                updateBundleClear = true; // update the bundle to refresh screen
            })

            const isSameDevice = this.#device === renderPass.device;

            // texturesExternal means there's a video
            // if there's a video it needs to be updated no matter what.
            // Also, it needs to be updated if the screen size changes
            const updateBundle = !isSameDevice || !renderPass.bundle || this.#texturesExternal.length || this.#screenResized || this.#textureUpdated || renderPass.meshUpdated;

            if (renderPass.hasVertexAndFragmentShader) {
                renderPass.descriptor.colorAttachments[0].view = swapChainTexture.createView();
                if (renderPass.depthWriteEnabled && (!renderPass.descriptor.depthStencilAttachment.view || this.#screenResized)) {
                    renderPass.descriptor.depthStencilAttachment.view = renderPass.textureDepth.createView();
                }

                if (updateBundle) {
                    this.#passBindGroup(renderPass, GPUShaderStage.FRAGMENT);
                    this.#passBindGroup(renderPass, GPUShaderStage.VERTEX);
                    /** @type {GPURenderBundleEncoderDescriptor} */
                    const bundleEncoderDescriptor = {
                        colorFormats: [this.#presentationFormat],
                        sampleCount: 1
                    }

                    if (renderPass.depthWriteEnabled) {
                        bundleEncoderDescriptor.depthStencilFormat = 'depth32float'
                    }

                    /** @type {GPURenderBundleEncoder} */
                    const bundleEncoder = this.#device.createRenderBundleEncoder(bundleEncoderDescriptor);
                    const bundleEncoderSwap = this.#device.createRenderBundleEncoder(bundleEncoderDescriptor);

                    bundleEncoder.setPipeline(renderPass.renderPipeline);
                    bundleEncoderSwap.setPipeline(renderPass.renderPipeline);

                    if (this.#uniforms.list.length) {
                        bundleEncoder.setBindGroup(0, renderPass.vertexBindGroup);
                        bundleEncoder.setBindGroup(1, renderPass.fragmentBindGroup);

                        bundleEncoderSwap.setBindGroup(0, renderPass.vertexBindGroupSwap);
                        bundleEncoderSwap.setBindGroup(1, renderPass.fragmentBindGroupSwap);
                    }

                    // IF renderPass.meshUpdated
                    renderPass.vertexBufferInfo = new VertexBufferInfo(renderPass.vertexArray);
                    renderPass.vertexBuffer = this.#createAndMapBuffer(renderPass.vertexArray, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST);
                    renderPass.meshUpdated = false;
                    // END IF renderPass.meshUpdated

                    console.log(renderPass.fragmentBindGroup === renderPass.fragmentBindGroupSwap);
                    bundleEncoder.setVertexBuffer(0, renderPass.vertexBuffer);
                    bundleEncoderSwap.setVertexBuffer(0, renderPass.vertexBuffer);

                    // TODO: move this to renderPass because we can ask this just one time and have it as property
                    const isThereInstancing = renderPass.meshes.some(mesh => mesh.instanceCount > 1);
                    if (isThereInstancing) {
                        let vertexOffset = 0;
                        renderPass.meshes.forEach(mesh => {
                            bundleEncoder.draw(mesh.verticesCount, mesh.instanceCount, vertexOffset, 0);
                            bundleEncoderSwap.draw(mesh.verticesCount, mesh.instanceCount, vertexOffset, 0);
                            vertexOffset = mesh.verticesCount;
                        })
                    } else {
                        // no instancing, regular draw with all the meshes
                        bundleEncoder.draw(renderPass.vertexBufferInfo.vertexCount, 1);
                        bundleEncoderSwap.draw(renderPass.vertexBufferInfo.vertexCount, 1);
                    }
                    renderPass.bundle = bundleEncoder.finish();
                    renderPass.bundle.label = 1;
                    renderPass.bundleSwap = bundleEncoderSwap.finish();
                    renderPass.bundleSwap.label = 2;
                    renderPass.device = this.#device;
                }

                if (this.#isPingPongRequested) {
                    // console.log(renderPass.bundle, renderPass.bundleSwap);
                    [renderPass.bundle, renderPass.bundleSwap] = [renderPass.bundleSwap, renderPass.bundle];
                    // [renderPass.computeBindGroup, renderPass.computeBindGroupSwap] = [renderPass.computeBindGroupSwap, renderPass.computeBindGroup];
                    // [renderPass.vertexBindGroup, renderPass.vertexBindGroupSwap] = [renderPass.vertexBindGroupSwap, renderPass.vertexBindGroup];
                    // [renderPass.fragmentBindGroup, renderPass.fragmentBindGroupSwap] = [renderPass.fragmentBindGroupSwap, renderPass.fragmentBindGroup];
                    // console.log('swap');

                }

                const passEncoder = commandEncoder.beginRenderPass(renderPass.descriptor);
                // passEncoder.setBindGroup(1, renderPass.updateBindgroup);
                passEncoder.executeBundles([renderPass.bundle]);
                passEncoder.end();


                // Copy the rendering results from the swapchain into |texture2d.texture|.
                this.#textures2d.forEach(texture2d => {
                    if (texture2d.renderPassIndex === renderPass.index || !Number.isInteger(texture2d.renderPassIndex)) {
                        if (texture2d.copyCurrentTexture) {
                            commandEncoder.copyTextureToTexture(
                                {
                                    texture: swapChainTexture,
                                },
                                {
                                    texture: texture2d.texture,
                                },
                                this.#presentationSize
                            );
                        }
                    }
                });
                this.#texturesToCopy.forEach(texturePair => {
                    // this.#createTextureToSize(texturePair.b, texturePair.a.width, texturePair.a.height);
                    commandEncoder.copyTextureToTexture(
                        {
                            texture: texturePair.a,
                        },
                        {
                            texture: texturePair.b,
                        },
                        [texturePair.a.width, texturePair.a.height]
                    );
                });
                this.#texturesToCopy = [];
            }
            if (renderPass.hasComputeShader) {
                if (updateBundle) {
                    this.#passBindGroup(renderPass, GPUShaderStage.COMPUTE);
                }

                if (this.#isPingPongRequested) {
                    // console.log(renderPass.computeBindGroup, renderPass.computeBindGroupSwap);
                    [renderPass.computeBindGroup, renderPass.computeBindGroupSwap] = [renderPass.computeBindGroupSwap, renderPass.computeBindGroup];
                }

                const passEncoder = commandEncoder.beginComputePass();
                passEncoder.setPipeline(renderPass.computePipeline);
                if (this.#uniforms.list.length) {
                    passEncoder.setBindGroup(0, renderPass.computeBindGroup);
                }
                passEncoder.dispatchWorkgroups(
                    renderPass.workgroupCountX,
                    renderPass.workgroupCountY,
                    renderPass.workgroupCountZ
                );
                passEncoder.end();
            }
        });
        this.#screenResized = false;
        this.#textureUpdated = false;
        this.#isPingPongRequested = false;


        // let descriptor0 = null;
        // const group0 = this.#renderPasses.map(renderPass => {
        //     if(renderPass.depthWriteEnabled){
        //         descriptor0 = renderPass.descriptor
        //         return renderPass.bundle
        //     }
        // })
        // if(descriptor0){
        //     const passEncoder0 = commandEncoder.beginRenderPass(descriptor0);
        //     passEncoder0.executeBundles(group0);
        //     passEncoder0.end();
        // }


        // let descriptor1 = null;
        // const group1 = this.#renderPasses.map(renderPass => {
        //     if(!renderPass.depthWriteEnabled){
        //         descriptor1 = renderPass.descriptor
        //         return renderPass.bundle
        //     }
        // })
        // if(descriptor1){
        //     const passEncoder1 = commandEncoder.beginRenderPass(descriptor1);
        //     passEncoder1.executeBundles(group1);
        //     passEncoder1.end();
        // }





        this.#storages.list.forEach(storageItem => {
            if (storageItem.readable) {
                commandEncoder.copyBufferToBuffer(
                    storageItem.buffer /* source buffer */,
                    0 /* source offset */,
                    storageItem.bufferRead /* destination buffer */,
                    0 /* destination offset */,
                    storageItem.bufferRead.size /* size */
                );
            }
        });
        // ---------------------
        this.#commandsFinished.push(commandEncoder.finish());
        this.#device.queue.submit(this.#commandsFinished);
        this.#commandsFinished = [];
        //
        //this.#vertexArray = [];
        // reset mouse values because it doesn't happen by itself
        this.#mouseClick = false;
        this.#mouseWheel = false;
        this.#mouseDelta[0] = 0;
        this.#mouseDelta[1] = 0;

        const { mouseClick, mouseWheel, mouseDelta } = this.#uniforms;
        mouseClick.value = this.#mouseClick;
        mouseWheel.value = this.#mouseWheel;
        mouseDelta.value = this.#mouseDelta;
        await this.read();
    }
    async read() {
        if (this.#events.size === 0) {
            return;
        }
        const events = 'events';
        const eventRead = await this.readStorage(events);
        for (const [key, event] of this.#events) {
            const { id } = event;
            const eventId = id * 5
            const updated = eventRead[eventId]; // 5 is the length of each event data + id

            if (!!updated) {
                const a = eventRead[eventId + 1];
                const b = eventRead[eventId + 2];
                const c = eventRead[eventId + 3];
                const d = eventRead[eventId + 4];
                event?.callback([a, b, c, d]);
                const storageToUpdate = this.#storages.find(events);
                if (storageToUpdate) {
                    const data = storageToUpdate.value;
                    data[id * 5] = 0;
                    this.setStorage(events).setValue(data);
                }
            }
        }
    }

    /**
     * Import and prepend a common string to all RenderPass shaders.
     * If a list of common functions or structs needs to be appended to all
     * RenderPass.
     * @param {String} common string to prepend
     *
     * @example
     * import { structs } from './structs.js';
     * points.import(structs);
     *
     */
    import(common) {
        if (!this.#imports) {
            throw `can't call import after init`;
        }
        this.#imports.push(common);
    }


    swap() {
        this.#isPingPongRequested = true;
    }

    /**
     * Reference to the canvas assigned in the constructor
     * @type {HTMLCanvasElement}
     */
    get canvas() {
        return this.#canvas;
    }

    /**
     * @type {GPUDevice}
     */
    get device() {
        return this.#device;
    }
    get context() {
        return this.#context;
    }
    get fullscreen() {
        return this.#fullscreen;
    }

    /**
     * Gets the current time elapsed in milliseconds.
     */
    get time() {
        return this.#time;
    }

    /**
     * Get the time elapsed since the last frame was renderd, in milliseconds.
     */
    get deltaTime() {
        return this.#delta;
    }

    /**
     * Triggers the app to run in full screen mode
     * @type {Boolean}
     *
     * @example
     * points.fullscreen = true
     */
    set fullscreen(value) {
        if (value) {
            this.#lastFitWindow = this.#fitWindow;
            this.fitWindow = value;
            this.#canvas.requestFullscreen().catch(err => {
                throw `Error attempting to enable fullscreen mode: ${err.message} (${err.name})`;
            });
            this.#fullscreen = true;
        } else {
            document.exitFullscreen();
            this.#fullscreen = false;
            this.#resizeCanvasToDefault();
        }
    }

    /**
     * If the canvas has a fixed size e.g. `800x800`, `fitWindow` will fill
     * the available window space.
     * @param {Boolean} value
     * @throws {String} {@link Points#init} has not been called
     *
     * @example
     *  if (await points.init(renderPasses)) {
     *      points.fitWindow = isFitWindowData.isFitWindow;
     *      update();
     *  }
     */
    set fitWindow(value) {
        if (!this.#context) {
            throw 'fitWindow must be assigned after Points.init() call or you don\'t have a Canvas assigned in the constructor';
        }
        this.#fitWindow = value;
        if (this.#fitWindow) {
            this.#resizeCanvasToFitWindow();
        } else {
            this.#resizeCanvasToDefault();
        }
    }

    get presentationFormat() {
        return this.#presentationFormat;
    }

    /**
     * Set the maximum range the render textures can hold.
     * If you need HDR values use `16` or `32` float formats.
     * This value is used in the texture that is created when a fragment shader
     * returns its data, so if you use a `vec4` that goes beyond the default
     * capped of `0..1` like `vec4(16,0,1,1)`, then use `16` or `32`.
     *
     * {@link PresentationFormat}
     *
     * By default it has the `navigator.gpu.getPreferredCanvasFormat();` value.
     * @param {PresentationFormat|String|GPUTextureFormat} value
     */
    set presentationFormat(value) {
        this.#presentationFormat = value;
    }

    get debug() {
        return this.#debug;
    }
    /**
     * Shows or hides all the logs and warnings from the library.
     * Meant to be set as false in production environment.
     * By default is shows all the logs for development.
     * @param {Boolean} val
     * @default true
     * @example
     *
     * points.debug = false;
     */
    set debug(val) {
        this.#debug = val;
    }

    get scaleMode() {
        return this.#scaleMode;
    }

    /**
     * Select how the content should be displayed on different
     * screen sizes.
     * **This overrules each {@link RenderPass#scaleMode} assigned previously.**
     * ```text
     * FIT: Preserves both, but might show black bars or extend empty content. All content is visible.
     * COVER: Preserves both, but might crop width or height. All screen is covered.
     * WIDTH: Preserves the visibility of the width, but might crop the height.
     * HEIGHT: Preserves the visibility of the height, but might crop the width.
     * ```
     * @param {ScaleMode|Number} val
     * @default ScaleMode.HEIGHT
     * @example
     *
     * points.scaleMode = ScaleMode.COVER;
     */
    set scaleMode(val) {
        this.#scaleMode = +val;
        this.#renderPasses?.forEach(renderPass => renderPass.scaleMode = this.#scaleMode)
    }

    /**
     * Get the list of added uniforms, same as {@link uniforms}
     * @example
     *
     * points.setUniform('myuniform', 10);
     *
     * // later
     * points.params.myuniform.value = 12;
     */
    get params() {
        return this.#uniforms;
    }
    /**
     * @type {Uniforms & { [key: string]: Uniform }}
     *
     * Get the list of added uniforms, same as {@link params}, and also
     * you can add new uniforms directly to it.
     * @example
     *
     * // js
     * points.uniforms.myUniform = 12;
     *
     * // wgsl
     * let a = params.myUniform;
     * @see Uniforms
     */
    get uniforms() {
        return this.#uniforms;
    }
    /**
     * @type {Storages & { [key: string]: Storage }}
     *
     * Get the list of added storages and also
     * you can add new storages directly to it.
     * @example
     *
     * // js
     * points.storages.myStorage = 12;
     *
     * // wgsl
     * let a = myStorage;
     * @see Storages
     */
    get storages() {
        return this.#storages;
    }
    /**
     * @type {Constants & { [key: string]: Constant }}
     *
     * Get the list of added constants and also
     * you can add new constants directly to it.
     * @example
     *
     * // js
     * points.constants.MYCONST = 12;
     *
     * // wgsl
     * let a = myStorage;
     * @see Constants
     */
    get constants() {
        return this.#constants;
    }

    /**
     * Reset memory before calling again `init()`, this without calling
     * the constructor `new Points()`.
     * Useful to switch to a new set of shaders and erase internal references,
     * basically cleaning memory to start again. It also calls `.destroy()` on
     * buffers and textures.
     * A call to the constructor doesn't do this.
     * If you are going to call `destroy()` afterwards, there's no need to call
     * `reset()`.
     * This keeps the Device and Adapter alive.
     */
    reset() {
        cancelAnimationFrame(this.#animationFrameId);
        this.#abortController.abort();
        this.#fitWindow = false;

        this.#events = new Map();
        this.#textures2d?.forEach(t => t.texture.destroy());
        this.#textures2d = [];

        this.#texturesDepth2d?.forEach(t => t.texture.destroy());
        this.#texturesDepth2d = [];

        this.#textures2dArray?.forEach(t => t.texture.destroy());
        this.#textures2dArray = [];

        this.#texturesStorage2d?.forEach(t => t.texture.destroy());
        this.#texturesStorage2d = [];

        this.#bindingTextures?.forEach(t => t.texture.destroy());
        this.#bindingTextures = []; // TODO: review why so many Texture Views

        this.#renderPasses?.forEach(renderPass => {
            renderPass.destroy();
            renderPass = null;
        })
        this.#renderPasses = null;
        this.#postRenderPasses?.forEach(renderPass => {
            renderPass.destroy();
            renderPass = null;
        })
        this.#postRenderPasses = [];

        // TODO: make destroy method in Storages
        this.#storages.list?.forEach(s => { s.buffer.destroy(); s.bufferRead?.destroy(); });
        this.#storages = new Storages();

        // TODO: make destroy method in Uniforms
        this.#uniforms.list?.buffer.destroy();
        this.#meshUniforms?.buffer?.destroy();
        this.#cameraUniforms?.buffer?.destroy();
        this.#samplers?.forEach(s => null);
        this.#samplers = [];

        this.#layers?.forEach(l => l.buffer.destroy()); // TODO: review why buffer here
        this.#layers?.buffer?.destroy();
        this.#layers = new LayersArray();

        this.#initialized = false;
        this.#uniforms = new Uniforms();
        this.#meshUniforms = new UniformsArray();
        this.#cameraUniforms = new UniformsArray();


        this.#texturesExternal?.forEach(textureExternal => {
            const stream = textureExternal?.video.srcObject;
            stream?.getTracks().forEach(track => track.stop());
            textureExternal.texture = null;
        })
        this.#texturesExternal = [];

        clearCache();
        this.#constants = new Constants();
        this.#imports = [];
        this.#clock = new Clock();

        this.#pingPongEnabled = false;
        this.#isPingPongRequested = false;

        this.#baseInit();
    }

    /**
     * Nuke everything from memory.
     * Similar to reset, but it nullyfies everything to be garbage collected.
     * Calls `.destroy()` on buffers, textures, the Device and Adapter.
     * This would force a call to the constructor or to `reset()`.
     * If you are going to call `reset()` afterwards, then
     * there's no need to call `destroy()`.
     */
    destroy() {
        cancelAnimationFrame(this.#animationFrameId);
        this.#abortController.abort();

        this.#events = null;
        this.#textures2d.forEach(t => t.texture.destroy());
        this.#textures2d = null;

        this.#texturesDepth2d.forEach(t => t.texture.destroy());
        this.#texturesDepth2d = null;

        this.#textures2dArray.forEach(t => t.texture.destroy());
        this.#textures2dArray = null;

        this.#texturesStorage2d.forEach(t => t.texture.destroy());
        this.#texturesStorage2d = null;

        this.#bindingTextures.forEach(t => t.texture.destroy());
        this.#bindingTextures = null; // TODO: review why so many Texture Views

        this.#renderPasses.forEach(renderPass => {
            renderPass.destroy();
            renderPass = null;
        })
        this.#renderPasses = null;
        this.#postRenderPasses.forEach(renderPass => {
            renderPass.destroy();
            renderPass = null;
        })
        this.#postRenderPasses = null;

        this.#storages.list?.forEach(s => { s.buffer.destroy(); s.bufferRead?.destroy(); });
        this.#storages = null;
        this.#uniforms.list.buffer.destroy();
        this.#meshUniforms?.buffer?.destroy();
        this.#cameraUniforms?.buffer?.destroy();
        this.#samplers.forEach(s => null);
        this.#samplers = null;

        this.#layers.forEach(l => l.buffer.destroy()); // TODO: review why buffer here
        this.#layers?.buffer?.destroy();
        this.#layers = null;

        this.#initialized = null;
        this.#uniforms = null;
        this.#meshUniforms = null;
        this.#cameraUniforms = null;


        this.#texturesExternal.forEach(textureExternal => {
            const stream = textureExternal?.video.srcObject;
            stream?.getTracks().forEach(track => track.stop());
            textureExternal.texture = null;
        })
        this.#texturesExternal = null;

        clearCache();
        this.#constants = null;
        this.#imports = null;
        this.#clock = null;

        this.#device.destroy();
        this.#device = null;
        this.#adapter = null;
    }
}

export default Points;
export { RenderPass, PrimitiveTopology, CullMode, LoadOp, PresentationFormat, FrontFace, ScaleMode, Uniform, Storage, Constant };
